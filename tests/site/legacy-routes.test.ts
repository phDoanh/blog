import assert from "node:assert/strict"
import { test } from "node:test"
import type { QuartzPluginData } from "../../quartz/plugins/vfile"
import { legacySlug, virtualAliases } from "../../plugins/legacy-routes"

function note(slug: string, relativePath: string, labels: Record<string, string> = {}) {
  return { slug, relativePath, tagLabels: labels } as QuartzPluginData
}

test("a real source keeps its old identity, but only generated pages need extra aliases", () => {
  const alpha = note("case/legacy-note", "Case/Legacy Note.md", {
    genai: "GenAI",
    beginner: "Beginner",
  })
  const pages = [
    alpha,
    note("case/index", "case/index.md"),
    note("tags/genai", "tags/genai.md"),
    note("tags/beginner", "tags/Beginner.md"),
  ]
  assert.equal(legacySlug(alpha, pages), "Case/Legacy-Note")
  assert.equal(legacySlug(pages[1], pages), "Case/index")
  assert.equal(legacySlug(pages[2], pages), "tags/GenAI")
  assert.deepEqual(
    [...virtualAliases(pages)],
    [
      ["Case/index", "case/index"],
      ["tags/GenAI", "tags/genai"],
    ],
  )
})

test("ignore unavailable destinations, unsafe labels and occupied aliases", () => {
  const source = note("a", "a.md", { absent: "Absent", tag: "../Tag", genai: "GenAI" })
  const occupied = { ...source, aliases: ["tags/GenAI"] } as QuartzPluginData
  const pages = [occupied, note("tags/tag", "tags/tag.md"), note("tags/genai", "tags/genai.md")]
  assert.deepEqual([...virtualAliases(pages)], [])
  assert.equal(legacySlug(pages[1], pages), "tags/tag")
})
