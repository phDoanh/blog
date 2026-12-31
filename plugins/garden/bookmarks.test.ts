import assert from "node:assert/strict"
import test from "node:test"
import { changeMembership, legacySlug, newestFirst, readBookmarks, savedSlugs } from "./bookmarks"

const a = "guides/alpha"
const d = "case/legacy-note"
const index = {
  [a]: { filePath: "guides/alpha.md" },
  [d]: { filePath: "Case/Legacy Note.md" },
}

function fixture(initial: string) {
  let value = initial
  return {
    getItem: () => value,
    setItem(key: string, next: string) {
      assert.equal(key, "quartz-bookmarks")
      value = next
    },
  }
}

test("PL-08: v4 keys retain case, Unicode and punctuation rules", () => {
  assert.equal(legacySlug("Đọc/A&B%?#.vi.md"), "Đọc/A-and-B-percent.vi")
  assert.equal(legacySlug("Case/_index.md"), "Case/index")
  const keys = ["Missing", "Case/Legacy-Note", d, "guides/ALPHA"]
  const store = fixture(JSON.stringify(keys))
  assert.deepEqual([...savedSlugs(index, readBookmarks(store))], [d, a])
  assert.equal(changeMembership(store, d, "Case/Legacy-Note", true), false)
  assert.equal(store.getItem(), JSON.stringify(keys))
  assert.equal(changeMembership(store, d, "Case/Legacy-Note", false), true)
  assert.deepEqual(readBookmarks(store), ["Missing", "guides/ALPHA"])
  assert.equal(changeMembership(store, d, "Case/Legacy-Note", true), true)
  assert.deepEqual(readBookmarks(store), ["Missing", "guides/ALPHA", "Case/Legacy-Note"])
})

test("PL-02: a rejected write or unreadable state never replaces earlier saves", () => {
  for (const original of ["not json", "null", "{}", '["Case/Legacy-Note",1]']) {
    const store = fixture(original)
    assert.throws(() => changeMembership(store, a, a, true))
    assert.equal(store.getItem(), original)
  }
  const store = fixture(JSON.stringify([d]))
  store.setItem = () => {
    throw new Error("quota")
  }
  assert.throws(() => changeMembership(store, a, a, true), /quota/)
  assert.deepEqual(readBookmarks(store), [d])
})

test("PL-03: overlapping confirmations are idempotent and read the latest state", () => {
  const store = fixture("[]")
  assert.equal(changeMembership(store, d, "Case/Legacy-Note", true), true)
  assert.equal(changeMembership(store, a, a, true), true)
  assert.equal(changeMembership(store, a, a, true), false)
  assert.deepEqual(readBookmarks(store), ["Case/Legacy-Note", a])
  assert.equal(changeMembership(store, a, a, false), true)
  assert.equal(changeMembership(store, a, a, false), false)
  assert.deepEqual(readBookmarks(store), ["Case/Legacy-Note"])
})

test("GO-01: sort by document date with an alphabetical fallback", () => {
  const pages = [
    { title: "Beta" },
    { title: "Alpha", date: "invalid" },
    { title: "Gamma", date: "2025-01-01" },
    { title: "Delta", date: "2026-01-01" },
  ]
  assert.deepEqual(
    pages.sort(newestFirst).map((p) => p.title),
    ["Delta", "Gamma", "Alpha", "Beta"],
  )
})
