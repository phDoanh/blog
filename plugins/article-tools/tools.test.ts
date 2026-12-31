import { strict as assert } from "node:assert"
import test from "node:test"
import { editUrl, historyUrls } from "./source"
import { uniqueAuthors, visibleAuthors } from "./contributors"

test("CMS and blame preserve original collection, subfolders, case and language suffix", () => {
  const base = "https://example.org/notes/"
  const path = "Case/Deep/Legacy-Note.vi.md"
  assert.equal(
    editUrl(base, "case/deep/legacy-note.vi", path),
    base + "admin/index.htm#/collections/Case/entries/Deep/Legacy-Note.vi",
  )
  const { api, blame } = historyUrls(path)
  assert.equal(api, "https://api.github.com/repos/PhDoanh/content/commits?path=" + path)
  assert.equal(blame, "https://github.com/PhDoanh/content/blame/main/" + path)
  const special = "Case/日本語 + A&B #1.md"
  assert.equal(new URL(historyUrls(special).api).searchParams.get("path"), special)
  assert.equal(
    decodeURIComponent(new URL(historyUrls(special).blame).pathname),
    "/PhDoanh/content/blame/main/" + special,
  )
})

test("Edit excludes special sections and index routes, not similarly named articles", () => {
  const base = "https://example.org/"
  for (const slug of [
    "index",
    "guides/index",
    "tags",
    "tags/one",
    "contribution",
    "contribution/child",
    "beyond-code",
    "resources-hub",
    "resources-hub/more",
  ]) {
    assert.equal(editUrl(base, slug, slug + ".md"), undefined, slug)
  }
  assert.equal(editUrl(base, "guides/note", undefined), undefined)
  assert.equal(
    editUrl(base, "guides/indexing", "guides/indexing.md"),
    base + "admin/index.htm#/collections/guides/entries/indexing",
  )
})

test("unique authors retain first commit order and one history slot at either limit", () => {
  const commits = Array.from({ length: 22 }, (_, i) => ({
    author: { id: i + 1, login: "writer-" + i, html_url: "https://example.org/u/" + i },
  }))
  const authors = uniqueAuthors([{ author: null }, commits[0], ...commits])
  assert.equal(authors.length, 22)
  assert.equal(authors[0].name, "writer-0")
  assert.equal(authors[1].name, "writer-1")
  for (const limit of [5, 20]) {
    const { visible, hidden } = visibleAuthors(authors, limit)
    assert.equal(visible.length + 1, limit)
    assert.equal(visible.length + hidden, 22)
    assert.equal(visibleAuthors(authors.slice(0, limit), limit).hidden, 1)
    assert.equal(visibleAuthors(authors.slice(0, limit - 1), limit).hidden, 0)
  }
})

test("empty responses, malformed data and unsafe profile URLs are distinct", () => {
  assert.deepEqual(uniqueAuthors([]), [])
  assert.throws(() => uniqueAuthors({ message: "error" }))
  const [author] = uniqueAuthors([
    {
      author: {
        id: 42,
        login: "writer",
        html_url: "javascript:alert(1)",
        avatar_url: "data:text/html,bad",
      },
      commit: { author: { name: "<name>" } },
    },
  ])
  assert.equal(author.name, "<name>")
  assert.equal(author.link, "https://github.com/writer")
  assert.equal(new URL(author.avatar).hostname, "github.com")
})
