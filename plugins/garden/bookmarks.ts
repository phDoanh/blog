export const bookmarkKey = "quartz-bookmarks"
type BookmarkStorage = Pick<Storage, "getItem" | "setItem">

// Reproduce the v4 slug for a published source, including its original case.
// Keep the v4 spelling on disk; v5 only resolves it to a route in memory.
export function legacySlug(filePath: string): string {
  return filePath
    .replaceAll("\\", "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\.(md|html)$/, "")
    .replace(/\s/g, "-")
    .replace(/&/g, "-and-")
    .replace(/%/g, "-percent")
    .replace(/[?#]/g, "")
    .replace(/_index$/, "index")
}

export function readBookmarks(storage: BookmarkStorage): string[] {
  const data: unknown = JSON.parse(storage.getItem(bookmarkKey) ?? "[]")
  if (!Array.isArray(data) || !data.every((key) => typeof key === "string")) {
    throw new Error("Unrecognized bookmark data")
  }
  return data
}

function matches(key: string, slug: string, legacy: string): boolean {
  const lower = key.toLowerCase()
  return lower === slug.toLowerCase() || lower === legacy.toLowerCase()
}

export function hasBookmark(keys: string[], slug: string, legacy: string): boolean {
  return keys.some((key) => matches(key, slug, legacy))
}

// Display-only lookup. Never feed this filtered set back into storage: it
// intentionally omits missing notes and collapses duplicate v4/v5 spellings.
export function savedSlugs(
  index: Record<string, { filePath?: string }>,
  keys?: string[],
): Set<string> {
  if (!keys) {
    try {
      keys = readBookmarks(localStorage)
    } catch {
      return new Set()
    }
  }
  const routes = new Map<string, string>()
  for (const [slug, page] of Object.entries(index)) {
    if (page.filePath) routes.set(legacySlug(page.filePath).toLowerCase(), slug)
    routes.set(slug.toLowerCase(), slug)
  }
  const saved = new Set<string>()
  for (const key of keys) {
    const slug = routes.get(key.toLowerCase())
    if (slug) saved.add(slug)
  }
  return saved
}

// Set an explicit intent, not a blind toggle: a second tab can confirm first.
// Any parse, access or quota error must escape before a UI/worker notification.
export function changeMembership(
  storage: BookmarkStorage,
  slug: string,
  legacy: string,
  save: boolean,
): boolean {
  const keys = readBookmarks(storage)
  if (hasBookmark(keys, slug, legacy) === save) return false
  const next = save ? [...keys, legacy] : keys.filter((key) => !matches(key, slug, legacy))
  storage.setItem(bookmarkKey, JSON.stringify(next))
  return true
}

type DatedPage = { title: string; date?: string | Date }
function timestamp(page: DatedPage): number {
  const date = page.date ? new Date(page.date).getTime() : NaN
  return Number.isFinite(date) ? date : -Infinity
}

export function newestFirst(a: DatedPage, b: DatedPage): number {
  return timestamp(b) - timestamp(a) || a.title.localeCompare(b.title)
}
