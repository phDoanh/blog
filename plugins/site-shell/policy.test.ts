import assert from "node:assert/strict"
import test from "node:test"
import { selectSiblings, originalLabels, visibleTags, explorable } from "./policy"
import type { QuartzPluginData } from "../../quartz/plugins/vfile"

test("Recent Articles includes only real siblings and counts the remainder before slicing", () => {
  const note = (slug: string, day: number) =>
    ({
      slug,
      filePath: `${slug}.md`,
      dates: { modified: new Date(2025, 0, day) },
      defaultDateType: "modified",
    }) as QuartzPluginData
  const notes = [
    note("guides/index", 1),
    note("guides/alpha", 12),
    note("guides/beta", 10),
    ...Array.from({ length: 7 }, (_, i) => note(`guides/lesson-${i + 1}`, i + 2)),
    note("guides/other/nested", 20),
    note("elsewhere/example", 19),
    { slug: "guides/index" } as QuartzPluginData,
  ]
  const alpha = selectSiblings("guides/alpha", notes)
  assert.deepEqual(
    alpha.pages.map((p) => p.slug),
    ["guides/beta", "guides/lesson-7", "guides/lesson-6", "guides/lesson-5", "guides/lesson-4"],
  )
  assert.equal(alpha.remaining, 4)
  assert.equal(alpha.folder, "guides/index")
  assert.equal(selectSiblings("guides/beta", notes).pages[0].slug, "guides/alpha")
  assert.equal(selectSiblings("elsewhere/example", notes).remaining, 0)
  assert.equal(selectSiblings("tags/example", [note("tags/other", 10)]).pages.length, 0)
  assert.equal(selectSiblings("index", [note("home", 1)]).folder, "index")
})

test("tag labels retain source case without changing navigation keys or exposing control tags", () => {
  const tags = ["explorable", "systems", "beginner", "genai"]
  const labels = originalLabels(["explorable", "systems", "Beginner", "GenAI", "genai"], tags)
  assert.deepEqual(
    visibleTags("guides/alpha", tags).map((t) => labels[t]),
    ["systems", "Beginner", "GenAI"],
  )
  assert.deepEqual(visibleTags("resources-hub", tags), [])
  assert.deepEqual(originalLabels("Mixed Case, Other", ["mixed-case"]), {
    "mixed-case": "Mixed-Case",
  })
  assert.deepEqual(originalLabels(undefined, []), {})
})

test("the native Explorer can serialize its filter and retain folders without exposing unmarked notes", () => {
  const filter = Function(`return (${explorable.toString()})`)()
  assert.equal(filter({ isFolder: true }), true)
  assert.equal(filter({ isFolder: false, data: { tags: ["explorable"] } }), true)
  assert.equal(filter({ isFolder: false, data: { tags: ["systems"] } }), false)
  assert.equal(filter({ isFolder: false }), false)
})
