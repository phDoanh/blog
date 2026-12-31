import assert from "node:assert/strict"
import test from "node:test"
import type { QuartzPluginData } from "../../quartz/plugins/vfile"
import type { FilePath, FullSlug, SimpleSlug } from "../../quartz/util/path"
import { suggest } from "./next"

function note(slug: string, fields = {}, links: string[] = []): QuartzPluginData {
  return {
    slug: slug as FullSlug,
    filePath: `${slug}.md` as FilePath,
    frontmatter: { title: slug, publish: true, tags: [], ...fields },
    links: links as SimpleSlug[],
  }
}

test("editorial hints only resolve to public articles in the reader's language", () => {
  const fields = { lang: "vi" }
  const excluded = [
    ...[
      "tags/git",
      "guides/index",
      "index",
      "resources-hub",
      "contribution",
      "bookmarks",
      "git.vi",
    ].map((slug) => note(slug, fields)),
    note("draft", { ...fields, draft: "true" }),
    note("unpublished", { ...fields, publish: false }),
    note("hidden", { ...fields, hidden: true }),
    note("japanese", { lang: "ja" }),
    { ...note("private", fields), unlisted: true },
    { ...note("virtual", fields), filePath: undefined },
  ]
  const base = note("basics", fields)
  const follow = note("follow", fields)
  for (const candidate of [...excluded, follow]) {
    const current = note("git", { lang: "vi-VN", next: candidate.slug, prerequisite: "basics" })
    const result = suggest(current, [current, ...excluded, base, follow])
    assert.equal(result?.slug, candidate === follow ? "follow" : "basics", candidate.slug)
    assert.equal(result?.label, candidate === follow ? "Đọc tiếp" : "Kiến thức nền")
  }
})

test("a numbered series continues within its folder, but unrelated siblings are not enough", () => {
  const first = note("guides/lesson-01", { title: "Lesson 01" })
  const second = note("guides/lesson-02", { title: "Lesson 02" })
  const others = [first, note("guides/lesson-03"), note("other/lesson-02"), note("guides/alpha")]
  assert.equal(suggest(first, others), undefined)
  assert.deepEqual(suggest(first, [...others, second]), {
    slug: "guides/lesson-02",
    title: "Lesson 02",
    label: "Read next",
    reason: "The next lesson in this series.",
  })
})

test("Japanese readers get a direct link before a backlink, then a specific shared tag", () => {
  const fields = { lang: "ja", tags: ["git"] }
  const current = note("git", { ...fields, next: "missing" }, ["direct", "git.vi"])
  const same = note("another", fields)
  const back = note("back", { lang: "ja" }, ["git"])
  const direct = note("direct", { lang: "ja-JP" })
  const pages = [same, back, direct, note("git.vi", { lang: "vi" })]
  assert.deepEqual(suggest(current, pages), {
    slug: "direct",
    title: "direct",
    label: "次に読む",
    reason: "本文で紹介した記事です。",
  })
  assert.equal(suggest(current, [same, back])?.slug, "back")
  assert.match(suggest(current, [same])!.reason, /git/)
})

test("specific topics, adjacent difficulty, folder and slug break ties without inventing a connection", () => {
  const tags = ["genai", "beginner", "explorable", "expert"]
  const current = note("git/intro", { tags: [...tags, "rebase"] })
  const unrelated = note("git/shell", { tags })
  assert.equal(suggest(current, [current, unrelated]), undefined)
  const same = note("git/basics", { tags: ["beginner", "rebase"] })
  const step = { tags: ["intermediate", "rebase"] }
  const other = note("elsewhere/next", step)
  const pages = [same, other, note("git/z", step), note("git/a", step)]
  assert.equal(suggest(current, [same, other])?.slug, "elsewhere/next")
  assert.equal(suggest(current, pages)?.slug, "git/a")
  assert.equal(suggest(current, pages.reverse())?.slug, "git/a")
  assert.equal(suggest(other, [current])?.label, "Background reading")
  assert.match(suggest(other, [current])!.reason, /rebase/)
})
