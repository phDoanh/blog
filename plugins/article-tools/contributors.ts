export interface Author {
  name: string
  link: string
  avatar: string
}

function webUrl(value: unknown, fallback: string): URL {
  if (typeof value === "string" && URL.canParse(value)) {
    const url = new URL(value)
    if (url.protocol === "https:" || url.protocol === "http:") return url
  }
  return new URL(fallback)
}

export function uniqueAuthors(commits: unknown): Author[] {
  if (!Array.isArray(commits)) throw new Error("Invalid commit history")
  const authors = new Map<number, Author>()
  for (const item of commits) {
    const author = item?.author
    if (!Number.isSafeInteger(author?.id) || author.id <= 0 || authors.has(author.id)) continue
    const login = typeof author.login === "string" ? author.login : ""
    const name = item.commit?.author?.name
    const avatar = webUrl(author.avatar_url, "https://github.com/identicons/placeholder.png")
    avatar.searchParams.set("s", "32")
    authors.set(author.id, {
      name: typeof name === "string" && name ? name : login || "Unknown",
      link: webUrl(author.html_url, "https://github.com/" + encodeURIComponent(login)).href,
      avatar: avatar.href,
    })
  }
  return [...authors.values()]
}

export function visibleAuthors(authors: Author[], limit: number) {
  // The final slot is always the history link, even at exactly the display limit.
  const visible = authors.slice(0, limit - 1)
  return { visible, hidden: authors.length - visible.length }
}
