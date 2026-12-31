import assert from "node:assert/strict"
import test from "node:test"
import { accepted } from "./client"

test("Refreshing a saved tutorial must distinguish a fresh download from a retained stale copy", () => {
  const old = { available: true, success: false }
  assert.equal(accepted(old, false), true)
  assert.equal(accepted(old, true), false)
  assert.equal(accepted({ success: true, available: true }, true), true)
  assert.equal(accepted({ success: true, available: false }, true), false)
})
