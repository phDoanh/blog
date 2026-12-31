import { simplifySlug, slugTag, type FullSlug } from "../../quartz/util/path"

type Note = {
  title?: string
  links?: string[]
  tags?: string[]
  tagLabels?: Record<string, string>
  filePath?: string
}
export type GraphIndex = Record<string, Note>
export type Graph = {
  nodes: Map<string, string>
  edges: { source: string; target: string }[]
}

export function identity(slug: string): string {
  return simplifySlug(slug as FullSlug)
}

// Keep the v4 spelling on disk. Re-reading a valid v4/v5 record is a no-op;
// an unreadable store is not an empty history that we can overwrite.
export function visit(raw: string | null, current: string, legacy: string) {
  const visited = new Set<string>([current])
  let write: string | undefined
  try {
    const keys: unknown = JSON.parse(raw ?? "[]")
    if (Array.isArray(keys) && keys.every((value) => typeof value === "string")) {
      const known = keys.map((key) => identity(slugTag(key)))
      if (!known.includes(current) && !keys.includes(legacy)) {
        write = JSON.stringify([...keys, legacy])
      }
      for (const key of known) visited.add(key)
    }
  } catch {
    // The graphs are still usable with no history.
  }
  return { visited, write }
}

function edgesBetween(nodes: Map<string, string>, links: Map<string, Set<string>>): Graph {
  const edges: Graph["edges"] = []
  for (const source of nodes.keys()) {
    for (const target of links.get(source) ?? []) {
      if (nodes.has(target)) edges.push({ source, target })
    }
  }
  return { nodes, edges }
}

export function gardenGraph(index: GraphIndex, saved: Set<string>): Graph {
  const nodes = new Map<string, string>()
  const links = new Map<string, Set<string>>()
  for (const slug of saved) {
    const id = identity(slug)
    if (!Object.hasOwn(index, slug) || id.endsWith("/") || id.startsWith("tags/")) continue
    nodes.set(id, index[slug].title || id)
    links.set(id, new Set(index[slug].links?.map(identity)))
  }
  return edgesBetween(nodes, links)
}

export function articleGraph(index: GraphIndex, slug: string): Graph {
  const current = identity(slug)
  const nodes = new Map<string, string>()
  const links = new Map<string, Set<string>>()
  if (current === "tags/explorable") return { nodes, edges: [] }

  const labels = new Map<string, string>()
  for (const [path, note] of Object.entries(index)) {
    const id = identity(path)
    if (id === "tags/explorable") continue
    if (!labels.has(id)) {
      labels.set(id, id.startsWith("tags/") ? "#" + id.slice(5) : note.title || id)
    }
    const outgoing = new Set(note.links?.map(identity))
    for (const tag of note.tags ?? []) {
      const name = slugTag(tag)
      if (
        !name ||
        name === "explorable" ||
        name.split("/").some((part) => !part || part === "." || part === "..")
      )
        continue
      const target = "tags/" + name
      if (!labels.has(target) || note.tagLabels?.[name]) {
        labels.set(target, "#" + (note.tagLabels?.[name] || tag))
      }
      outgoing.add(target)
    }
    links.set(id, outgoing)
  }
  // The current page may itself be a generated folder or tag without an
  // index entry. Never turn an arbitrary missing wikilink into a destination.
  nodes.set(current, labels.get(current) ?? current)
  for (const [id, title] of labels) {
    if (links.get(current)?.has(id) || links.get(id)?.has(current)) nodes.set(id, title)
  }
  return edgesBetween(nodes, links)
}
