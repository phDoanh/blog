import assert from "node:assert/strict"
import { test } from "node:test"
import { articleGraph, gardenGraph, visit, type GraphIndex } from "./model"

const index: GraphIndex = {
  "guides/a": {
    title: "Alpha",
    tags: ["explorable", "systems", "Beginner", "genai"],
    tagLabels: { genai: "GenAI" },
    links: ["guides/b", "unknown", "guides/b", "tags/explorable"],
  },
  "guides/b": { title: "Beta", tags: ["systems", "other"], links: ["notes/c"] },
  "notes/c": { title: "Gamma", links: ["guides/a"] },
  "notes/d": { title: "Delta" },
  "tags/explorable": { title: "Hidden tag" },
  other: { title: "Two hops away", links: ["guides/b"] },
}

test("See links: one hop both ways, induced directed edges and permitted tags only", () => {
  const graph = articleGraph(index, "guides/a")
  assert.deepEqual([...graph.nodes.keys()].sort(), [
    "guides/a",
    "guides/b",
    "notes/c",
    "tags/beginner",
    "tags/genai",
    "tags/systems",
  ])
  assert.equal(graph.nodes.get("tags/genai"), "#GenAI")
  assert.deepEqual(graph.edges.map(({ source, target }) => source + ":" + target).sort(), [
    "guides/a:guides/b",
    "guides/a:tags/beginner",
    "guides/a:tags/genai",
    "guides/a:tags/systems",
    "guides/b:notes/c",
    "guides/b:tags/systems",
    "notes/c:guides/a",
  ])
  assert.equal(articleGraph(index, "tags/explorable").nodes.size, 0)
})

test("Garden includes saved isolates and edges between saved articles only", () => {
  const saved = new Set(["unknown", "notes/d", "tags/explorable"])
  const graph = gardenGraph(index, saved)
  assert.deepEqual([...graph.nodes.keys()], ["notes/d"])
  assert.deepEqual(graph.edges, [])
  saved.add("guides/a").add("guides/b")
  assert.deepEqual(gardenGraph(index, saved).edges, [{ source: "guides/a", target: "guides/b" }])
  assert.equal(gardenGraph(index, new Set()).nodes.size, 0)
})

test("Graph identity follows the canonical destination for home and folder links", () => {
  const graph = articleGraph(
    {
      index: { title: "Home", links: ["guides/"] },
      "guides/index": { title: "Guides" },
    },
    "guides/index",
  )
  assert.deepEqual(graph.edges, [{ source: "/", target: "guides/" }])
})

test("Visited keys round-trip through v4 without rewriting unknown, invalid or duplicate state", () => {
  const legacy = "Case/Legacy-Note"
  const current = "case/legacy-note"
  const stored = '["unknown","Case/Legacy-Note"]'
  assert.equal(visit(stored, current, legacy).write, undefined)
  assert.equal(visit(stored, current, legacy).visited.has(current), true)
  assert.equal(visit('["case/legacy-note"]', current, legacy).write, undefined)
  assert.equal(
    visit('["Case/Legacy:Note"]', "case/legacynote", "Case/Legacy:Note").write,
    undefined,
  )
  assert.equal(
    visit('["Case/Legacy:Note"]', "notes/d", "notes/d").visited.has("case/legacynote"),
    true,
  )
  assert.equal(visit('["unknown"]', current, legacy).write, stored)
  assert.equal(visit(null, current, legacy).write, JSON.stringify([legacy]))
  for (const raw of ["{", "{}", "[null]", '"not an array"']) {
    assert.equal(visit(raw, current, legacy).write, undefined)
  }
})
