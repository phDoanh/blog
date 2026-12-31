import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const cli = fileURLToPath(new URL("./v5-output.mjs", import.meta.url))
const base = "https://phdoanh.github.io/blog/"
const redirect = (href) =>
  `<link rel="canonical" href="${href}"><script>location.replace("${href}" + location.hash)</script>
   <meta content="0; url=${href}" http-equiv="refresh">`
const page = (slug, body = "text") =>
  `<link rel="canonical" href="${base + slug.replace(/(^|\/)index$/, "$1")}">
   <link rel="manifest" href="/blog/site.webmanifest"><link rel="icon" href="/blog/static/favicon.ico">
   <body data-slug="${slug}"><article>${body}</article></body>`

function pair(t, count = 2) {
  const dir = mkdtempSync(join(tmpdir(), "v5-output-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const old = join(dir, "old")
  const next = join(dir, "next")
  function write(name, text, root = next) {
    const file = join(root, name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
  }
  for (const root of [old, next]) {
    const index = {}
    let items = ""
    let urls = ""
    for (let i = 0; i < count; i++) {
      const date = new Date(Date.UTC(2025, 1, 12 - i)).toISOString()
      const source = ["index", "Case/Legacy.vi"][i] ?? "note-" + i
      const slug = root === old ? source : source.toLowerCase()
      const url = base + (slug === "index" ? "" : slug)
      const richContent = "&lt;p&gt;SENSITIVE_TEXT&lt;/p&gt;"
      index[slug] = {
        slug,
        filePath: source + ".md",
        date,
        links: [],
        tags: [],
        title: "PRIVATE_TITLE",
        content: "SENSITIVE_TEXT",
        richContent,
      }
      if (i < 30)
        items += `<item><link>${url}</link><guid>${url}</guid><description><![CDATA[ ${richContent} ]]></description><pubDate>${new Date(date).toUTCString()}</pubDate></item>`
      urls += `<url><loc>${url}</loc><lastmod>${date}</lastmod></url>`
      write(
        slug + ".html",
        page(
          slug,
          i === 1
            ? '<h2 id="計算例">SENSITIVE_TEXT</h2>'
            : '<a href="/blog/Case/Legacy.vi#%E8%A8%88%E7%AE%97%E4%BE%8B">link</a>',
        ),
        root,
      )
    }
    write("alias.html", redirect(root === old ? "./Case/Legacy.vi" : "./case/legacy.vi"), root)
    for (const slug of ["404", "bookmarks", "offline"]) write(slug + ".html", page(slug), root)
    write("static/contentIndex.json", JSON.stringify(index), root)
    write("sitemap.xml", `<urlset>${urls}</urlset>`, root)
    write("index.xml", `<rss><channel>${items}</channel></rss>`, root)
    for (const asset of [
      "sw.js",
      "admin/index.htm",
      "admin/config.yml",
      "static/robots.txt",
      "static/favicon.ico",
    ])
      write(asset, "unchanged", root)
    write(
      "site.webmanifest",
      JSON.stringify({
        name: "demo",
        scope: "./",
        start_url: "./",
        icons: [{ src: "static/favicon.ico" }],
      }),
      root,
    )
  }
  write("Case/Legacy.vi.html", redirect("../case/legacy.vi"))
  function run(failure) {
    const { status, stdout, stderr } = spawnSync(process.execPath, [cli, old, next], {
      encoding: "utf8",
    })
    assert.equal(stderr, "")
    assert.doesNotMatch(stdout, /PRIVATE_TITLE|SENSITIVE_TEXT|NOT_FOR_SITE|withheld\.html|計算例/)
    const report = JSON.parse(stdout)
    assert.equal(status, failure ? 1 : 0, stdout)
    if (failure) assert.ok(report.errors[failure], stdout)
    return report
  }
  return { write, run, next, read: (path) => readFileSync(join(next, path), "utf8") }
}

test("PA-01 / MO-02: exact source identity across case redirects, aliases, Unicode fragments and a capped feed", (t) => {
  const { run } = pair(t, 31)
  const result = run()
  assert.equal(result.matchedSources, 31)
  assert.equal(result.headings, 1)
  assert.equal(result.caseRedirects, 1)
  assert.equal(result.aliases, 1)
  assert.equal(result.rss, 30)
})

test("PA-01: missing old path, alias to wrong document, redirect loop and lost fragment", (t) => {
  const { run, write, next } = pair(t)
  rmSync(join(next, "Case/Legacy.vi.html"))
  run("missingRoutes")
  write("Case/Legacy.vi.html", redirect("../case/legacy.vi"))
  write("alias.html", redirect("./"))
  run("wrongDestination")
  write("alias.html", redirect("./alias"))
  run("invalidRedirect")
  write("alias.html", redirect("./case/legacy.vi"))
  write("case/legacy.vi.html", page("case/legacy.vi"))
  assert.ok(run("missingHeadings").errors.brokenLocalLinks)
})

test("PA-01: a changed filePath must fail even at the same route and count", (t) => {
  const { run, read, write } = pair(t)
  const path = "static/contentIndex.json"
  write(path, read(path).replace("Case/Legacy.vi.md", "case/legacy.vi.md"))
  assert.equal(run("missingSources").errors.unexpectedSources, 1)
})

test("MO-02: reject reordered items and excerpt-only RSS", (t) => {
  const { run, read, write } = pair(t)
  const feed = read("index.xml")
  write("index.xml", feed.replace(/(<item>.*?<\/item>)(<item>.*?<\/item>)/, "$2$1"))
  run("rss")
  write(
    "index.xml",
    feed.replace(/<description>.*?<\/description>/, "<description>excerpt</description>"),
  )
  run("rssHtml")
})

for (const [path, content, error] of [
  ["notes/withheld.html", "secret", "privacy"],
  ["misc.bin", "\0NOT_FOR_SITE SENSITIVE_TEXT", "privacy"],
  ["static/contentIndex.json", "{PRIVATE_TITLE", "invalidIndex"],
  ["admin/config.yml", "changed", "cms"],
  ["site.webmanifest", "{}", "manifest"],
  ["static/favicon.ico", "", "favicon"],
  ["sitemap.xml", "<urlset></urlset>", "sitemap"],
  ["index.xml", "<rss><channel></channel></rss>", "rss"],
  ["offline.html", page("404"), "invalidPage"],
])
  test(`EL-01 / MO: reject ${path} (${error}) without exposing contents`, (t) => {
    const { run, write } = pair(t)
    write(path, content)
    run(error)
  })
