import assert from "node:assert/strict"
import test from "node:test"
import { revision } from "./revision"

test("a rebuild, reflow or equivalent Vietnamese spelling keeps the same article revision", () => {
  const body = "Bắt đầu\nRun the example."
  const id = revision(body)
  assert.match(id, /^[0-9a-f]{16,64}$/)
  assert.equal(revision(body), id)
  assert.equal(revision("  Bắt\tđầu\r\n\r\nRun the\u00a0example.  ".normalize("NFD")), id)
})

test("small but significant edits to a technical example change the revision", () => {
  const id = revision("Set MAX = 3")
  for (const edit of ["Set MAX = 4", "Set max = 3", "Set MAX += 3", "Unset MAX = 3"]) {
    assert.notEqual(revision(edit), id)
  }
})
