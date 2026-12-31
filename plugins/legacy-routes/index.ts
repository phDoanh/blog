import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzEmitterPluginInstance } from "../../quartz/plugins/types"
import { defaultProcessedContent, type QuartzPluginData } from "../../quartz/plugins/vfile"
import type { FilePath, FullSlug } from "../../quartz/util/path"

// v4 kept case. v5 natively redirects Markdown files but its generated
// tag and folder pages have no original filename to infer that case from.
function originalPath(page: QuartzPluginData): string {
  return (page.relativePath ?? "")
    .replace(/\.md$/i, "")
    .replace(/(^|\/)_index$/, "$1index")
    .replace(/\s/g, "-")
    .replace(/&/g, "-and-")
    .replace(/%/g, "-percent")
    .replace(/[?#]/g, "")
}

function oldNames(pages: QuartzPluginData[]) {
  const names = new Map<string, string>()
  const add = (old: string, current: string) => {
    if (old === current || old.toLowerCase() !== current) return
    if (
      old.split("/").some((part) => !part || part === "." || part === ".." || /[\\<>":]/.test(part))
    )
      return
    names.set(old, current)
  }
  for (const page of pages) {
    const path = originalPath(page).split("/")
    const slug = (page.slug ?? "").split("/")
    for (let depth = 1; depth < path.length && depth < slug.length; depth++) {
      add(path.slice(0, depth).join("/") + "/index", slug.slice(0, depth).join("/") + "/index")
    }
    const labels = page.tagLabels as Record<string, string> | undefined
    for (const [tag, label] of Object.entries(labels ?? {})) {
      const parts = tag.split("/")
      const original = label.split("/")
      for (let depth = 1; depth <= parts.length; depth++) {
        const prefix = "tags/" + parts.slice(0, depth).join("/")
        const old = "tags/" + original.slice(0, depth).join("/")
        add(old, prefix)
        add(old + "/index", prefix + "/index")
      }
    }
  }
  return names
}

export function legacySlug(page: QuartzPluginData, pages: QuartzPluginData[]): string {
  const slug = page.slug ?? ""
  const original = originalPath(page)
  if (original.toLowerCase() === slug && original !== slug) return original
  if (slug.startsWith("tags/") || slug.endsWith("/index")) {
    for (const [old, current] of oldNames(pages)) if (current === slug) return old
  }
  return slug
}

export function virtualAliases(pages: QuartzPluginData[]) {
  const live = new Set<string>()
  const reserved = new Set<string>()
  for (const page of pages) {
    if (page.slug) live.add(page.slug)
    reserved.add(originalPath(page))
    for (const alias of page.aliases ?? []) reserved.add(alias)
  }
  const moves = oldNames(pages)
  for (const [from, to] of moves) {
    if (!live.has(to) || live.has(from) || reserved.has(from)) moves.delete(from)
  }
  return moves
}

// Delegate the redirect document, canonical, fragment and filesystem case
// checks to the installed plugin. Do not mutate the content or the index.
export function applyLegacyRoutes(config: QuartzConfig) {
  const aliases = config.plugins.emitters.find((plugin) => plugin.name === "AliasRedirects")
  if (!aliases) throw new Error("The blog requires AliasRedirects for v4 compatibility")
  const emit: QuartzEmitterPluginInstance["emit"] = (ctx, content, resources) => {
    const moves = virtualAliases(content.map(([, file]) => file.data))
    const virtual = Array.from(moves, ([from, to]) =>
      defaultProcessedContent({
        slug: to as FullSlug,
        relativePath: (from + ".md") as FilePath,
      }),
    )
    return aliases.emit(ctx, virtual, resources)
  }
  config.plugins.emitters.push({ name: "BlogLegacyRoutes", emit, partialEmit: emit })
}
