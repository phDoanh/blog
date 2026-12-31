import type { ExplorerOptions } from "@quartz-community/explorer"
import { byDateAndAlphabetical } from "../../quartz/components/PageList"
import type { QuartzPluginData } from "../../quartz/plugins/vfile"
import { slugTag, type FullSlug } from "../../quartz/util/path"

// Explorer serializes this callback into the page. Keep it free of closed-over values.
export const explorable: NonNullable<ExplorerOptions["filterFn"]> = (node) =>
  node.isFolder || (Array.isArray(node.data?.tags) && node.data.tags.includes("explorable"))

// Keep v5's canonical keys for routing, search and filtering. Only the displayed
// text uses the source spelling, with the punctuation substitutions of v4.
export function originalLabels(raw: unknown, tags: string[]): Record<string, string> {
  const values = Array.isArray(raw)
    ? raw
    : String(raw ?? "")
        .split(",")
        .map((s) => s.trim())
  const labels = new Map<string, string>()
  for (const value of values) {
    if (typeof value !== "number" && typeof value !== "string") continue
    const label = String(value)
    const key = slugTag(label)
    if (!key || !tags.includes(key) || labels.has(key)) continue
    labels.set(
      key,
      label
        .replace(/\s/g, "-")
        .replace(/&/g, "-and-")
        .replace(/%/g, "-percent")
        .replace(/[?#]/g, ""),
    )
  }
  return Object.fromEntries(labels)
}

export function visibleTags(slug: string, tags: string[]) {
  return slug === "resources-hub" ? [] : tags.filter((tag) => tag !== "explorable")
}

export function selectSiblings(slug: string, allFiles: QuartzPluginData[]) {
  const parent = (s: string) => s.slice(0, s.lastIndexOf("/") + 1)
  const dir = parent(slug)
  // v4 used only published Markdown files. v5 also passes generated routes,
  // including virtual duplicates of authored indexes, in allFiles.
  const eligible = allFiles.filter(
    (page) =>
      page.filePath &&
      !page.unlisted &&
      page.slug &&
      page.slug !== slug &&
      !page.slug.startsWith("tags/") &&
      parent(page.slug) === dir,
  )
  eligible.sort(byDateAndAlphabetical())
  const pages = eligible.slice(0, 5)
  return { pages, remaining: eligible.length - pages.length, folder: (dir + "index") as FullSlug }
}
