import assert from "node:assert/strict"
import test from "node:test"
import { bookmarkKey } from "../garden/bookmarks"
import { exportGarden, previewGarden } from "./portable"
import { readerKey } from "./state"

const index = { "guides/one": { filePath: "Guides/One.md" } }
const position = { heading: "install", fraction: 0.4, updatedAt: 123 }
const reader = {
  version: 1,
  enabled: false,
  progress: { "guides/one": position },
  seen: { "guides/one": "0123456789abcdef" },
}

function profile(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem(key: string, value: string) {
      data.set(key, value)
    },
    removeItem(key: string) {
      data.delete(key)
    },
  }
}

test("export includes only saved identities, progress, revisions and the reader preference", () => {
  const bookmarks = ["Guides/One", "Đọc/Missing"]
  const source = profile({
    [bookmarkKey]: JSON.stringify(bookmarks),
    [readerKey]: JSON.stringify(reader),
    visits: "private history",
    auth: "private key",
    cache: "offline files",
  })
  assert.deepEqual(JSON.parse(exportGarden(source)), {
    format: "quartz-garden",
    version: 1,
    bookmarks,
    reader,
  })
})

test("a clean profile previews without writing, then restores even unmatched saves", () => {
  const source = profile({
    [bookmarkKey]: '["Guides/One","Đọc/Missing"]',
    [readerKey]: JSON.stringify(reader),
  })
  const file = exportGarden(source)
  const target = profile()
  const plan = previewGarden(target, index, file)
  assert.equal(plan.bookmarks, 2)
  assert.equal(plan.progress, 1)
  assert.equal(plan.revisions, 1)
  assert.equal(plan.unmatched, 1)
  assert.equal(plan.enabled, false)
  assert.equal(plan.keepSetting, false)
  assert.equal(target.getItem(bookmarkKey), null)
  assert.equal(target.getItem(readerKey), null)
  plan.merge()
  assert.deepEqual(JSON.parse(exportGarden(target)), JSON.parse(file))
})

test("aliases dedupe, unknown case survives, and conflicting local records and opt-out win", () => {
  const target = profile({
    [bookmarkKey]: '["Guides/One","Old"]',
    [readerKey]: JSON.stringify(reader),
  })
  const file = JSON.stringify({
    format: "quartz-garden",
    version: 1,
    bookmarks: ["guides/one", "GUIDES/ONE", "Old", "old", "Lost", "Lost"],
    reader: {
      version: 1,
      enabled: true,
      progress: { "Guides/One": { ...position, updatedAt: 999 }, Lost: position },
      seen: { "guides/one": "ffffffffffffffff", Lost: "0123456789abcdef" },
    },
  })
  const plan = previewGarden(target, index, file)
  assert.equal(plan.bookmarks, 2)
  assert.equal(plan.progress, 1)
  assert.equal(plan.revisions, 1)
  assert.equal(plan.unmatched, 3)
  assert.equal(plan.duplicates, 4)
  assert.equal(plan.conflicts, 3)
  assert.equal(plan.keepSetting, true)
  assert.equal(plan.enabled, false)
  plan.merge()
  assert.deepEqual(JSON.parse(target.getItem(bookmarkKey)!), ["Guides/One", "Old", "old", "Lost"])
  assert.deepEqual(JSON.parse(target.getItem(readerKey)!), {
    ...reader,
    progress: { ...reader.progress, Lost: position },
    seen: { ...reader.seen, Lost: "0123456789abcdef" },
  })
  const repeat = previewGarden(target, index, file)
  assert.equal(repeat.duplicates, 8)
  assert.equal(repeat.conflicts, 3)
  target.setItem = () => assert.fail("repeated imports should not write")
  repeat.merge()
})

const file = JSON.stringify({
  format: "quartz-garden",
  version: 1,
  bookmarks: ["Guides/One"],
  reader,
})

test("a changed bookmark or reader snapshot blocks the entire stale merge", () => {
  for (const key of [bookmarkKey, readerKey]) {
    const target = profile()
    const plan = previewGarden(target, index, file)
    const newer = key === readerKey ? JSON.stringify({ ...reader, enabled: true }) : '["New"]'
    target.setItem(key, newer)
    assert.throws(() => plan.merge(), /changed/)
    assert.equal(target.getItem(key), newer)
    assert.equal(target.getItem(key === readerKey ? bookmarkKey : readerKey), null)
  }
})

test("failed writes restore the previous bytes, including missing keys", () => {
  for (const failed of [bookmarkKey, readerKey]) {
    for (const original of [null, '[ "Keep/Me" ]']) {
      const target = profile(original === null ? undefined : { [bookmarkKey]: original })
      const plan = previewGarden(target, index, file)
      const write = target.setItem
      target.setItem = (key, value) => {
        if (key === failed) throw Error("quota")
        write(key, value)
      }
      assert.throws(() => plan.merge(), /quota/)
      assert.equal(target.getItem(bookmarkKey), original)
      assert.equal(target.getItem(readerKey), null)
    }
  }
})

test("a concurrent save during a failed merge is never rolled back", () => {
  const target = profile()
  const plan = previewGarden(target, index, file)
  const write = target.setItem
  target.setItem = (key, value) => {
    if (key === readerKey) {
      write(bookmarkKey, '["Guides/One","Another"]')
      throw Error("quota")
    }
    write(key, value)
  }
  assert.throws(() => plan.merge(), /quota/)
  assert.equal(target.getItem(bookmarkKey), '["Guides/One","Another"]')
  assert.equal(target.getItem(readerKey), null)
})

test("malformed, oversized, unsafe and future files cannot produce a preview", () => {
  const target = profile()
  const valid = JSON.parse(file)
  for (const invalid of [
    "no json",
    " ".repeat(5 * 1024 * 1024) + file,
    "null",
    JSON.stringify({ ...valid, version: 2 }),
    JSON.stringify({ ...valid, format: "other" }),
    JSON.stringify({ ...valid, bookmarks: null }),
    ...[false, "", "../private", "__proto__", "https://example.org", "x".repeat(1025)].map((key) =>
      JSON.stringify({ ...valid, bookmarks: ["OK", key] }),
    ),
    ...[
      { version: 2 },
      { enabled: 1 },
      { progress: { Bad: { ...position, fraction: 1.1 } } },
      { progress: { ["__proto__"]: position } },
      { seen: { Bad: "not a digest" } },
    ].map((fields) => JSON.stringify({ ...valid, reader: { ...reader, ...fields } })),
  ])
    assert.throws(() => previewGarden(target, index, invalid))
  assert.equal(target.getItem(bookmarkKey), null)
  assert.equal(target.getItem(readerKey), null)
})

test("an unreadable local profile is never exported as empty or replaced by an import", () => {
  for (const [key, value] of [
    [bookmarkKey, "[null]"],
    [readerKey, "not json"],
    [readerKey, JSON.stringify({ ...reader, version: 2 })],
  ]) {
    const target = profile({ [key]: value })
    assert.throws(() => exportGarden(target))
    assert.throws(() => previewGarden(target, index, file))
    assert.equal(target.getItem(key), value)
  }
})
