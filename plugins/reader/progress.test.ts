import { strict as assert } from "node:assert"
import test from "node:test"
import { readingPosition, resumeHeading } from "./progress"

test("only meaningful progress on a long article replaces a bookmark", () => {
  assert.equal(readingPosition(-200, 1200, 800, false), undefined)
  assert.equal(readingPosition(100, 4000, 800, false), undefined)
  assert.equal(readingPosition(-60, 4000, 800, true), undefined)
  assert.equal(readingPosition(-1600, 4000, 800, false), 0.5)
})

test("arriving at the end only completes an article after reading it", () => {
  assert.equal(readingPosition(-3200, 4000, 800, false), undefined)
  assert.equal(readingPosition(-3300, 4000, 800, true), 1)
  assert.equal(readingPosition(-3199.8, 4000, 800, true), 1)
})

test("resume follows a moved heading, falling back to the preceding section after edits", () => {
  const sections = [
    { id: "intro", top: 100 },
    { id: "設定", top: 850 },
    { id: "Case", top: 1600 },
  ]
  assert.equal(resumeHeading(sections, "Case", 900)?.id, "Case")
  assert.equal(resumeHeading(sections, "case", 900)?.id, "設定")
  assert.equal(resumeHeading(sections, "deleted", 50), undefined)
})
