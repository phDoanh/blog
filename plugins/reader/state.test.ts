import assert from "node:assert/strict"
import test from "node:test"
import { editReader, emptyReader, parseReader, readerKey, readReader } from "./state"

function local(value: string | null = null) {
  return {
    getItem: (key: string) => (key === readerKey ? value : null),
    setItem: (_: string, raw: string) => {
      value = raw
    },
  }
}

test("Reader state preserves unicode and unknown article IDs without copying arbitrary fields", () => {
  const note = { heading: "計算例", fraction: 0.3, updatedAt: 1 }
  const raw = { ...emptyReader(), progress: { "a/đọc": note }, unrelated: "discard" }
  const result = parseReader(raw)
  assert.equal(Object.hasOwn(result, "unrelated"), false)
  assert.equal(result.progress["a/đọc"].heading, "計算例")
  assert.equal(Object.getPrototypeOf(result.progress), null)
  assert.notEqual(result.progress["a/đọc"], note)
  assert.deepEqual(parseReader(JSON.parse(JSON.stringify(result))), result)
})

test("Reader state rejects malformed, incompatible and nonlocal keys", () => {
  const s = emptyReader()
  const note = { heading: "x", fraction: 0.4, updatedAt: 1 }
  for (const v of [
    null,
    {},
    { ...s, version: 2 },
    { ...s, enabled: 1 },
    { ...s, seen: [] },
    { ...s, seen: { slug: "bad" } },
    { ...s, progress: { x: { ...note, fraction: 2 } } },
    { ...s, progress: { x: { ...note, updatedAt: -10 } } },
    ...["__proto__", "../file", "https://site.test", "/root", "x#part"].map((k) => ({
      ...s,
      progress: { [k]: note },
    })),
  ])
    assert.throws(() => parseReader(v))
})

test("Reader edits fail closed on unavailable or corrupt storage and keep the original value", () => {
  const s = local("not json")
  assert.equal(readReader(s).enabled, false)
  assert.equal(
    editReader((d) => {
      d.enabled = true
    }, s),
    false,
  )
  assert.equal(s.getItem(readerKey), "not json")
  const broken = {
    ...local(),
    setItem: () => {
      throw new Error("quota")
    },
  }
  assert.equal(
    editReader((d) => {
      d.enabled = false
    }, broken),
    false,
  )
  const ok = local()
  assert.equal(
    editReader((d) => {
      d.enabled = false
    }, ok),
    true,
  )
  assert.equal(readReader(ok).enabled, false)
  assert.equal(
    editReader((d) => {
      d.seen.test = "not-a-digest"
    }, ok),
    false,
  )
  assert.equal(readReader(ok).seen.test, undefined)
})
