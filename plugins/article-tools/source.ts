const excluded = new Set(["index", "tags", "contribution", "beyond-code", "resources-hub"])

// Never recover a repository filename from the public slug: v5 folds case
// and supports redirects. Encode path segments without losing folder separators.
function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/")
}

export function editUrl(base: string, slug: string, path?: string): string | undefined {
  if (!path || !slug || excluded.has(slug.split("/")[0]) || slug.endsWith("/index")) {
    return undefined
  }
  const [collection, ...rest] = path.split("/")
  const entry = rest.join("/").replace(/\.[^/.]+$/, "")
  return (
    base +
    "admin/index.htm#/collections/" +
    encodeURIComponent(collection) +
    "/entries" +
    (entry ? "/" + encodePath(entry) : "")
  )
}

export function historyUrls(path: string) {
  const file = encodePath(path)
  return {
    api: "https://api.github.com/repos/PhDoanh/content/commits?path=" + file,
    blame: "https://github.com/PhDoanh/content/blame/main/" + file,
  }
}
