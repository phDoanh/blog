import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const cli = fileURLToPath(new URL("./audit.mjs", import.meta.url))

function run(dir, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, dir, ...args], {
    encoding: "utf8",
  })
  assert.equal(stderr, "")
  assert.doesNotMatch(stdout, /NOT_FOR_SITE|SENSITIVE_TEXT|PRIVATE_ATTACHMENT/)
  const report = JSON.parse(stdout)
  assert.equal(status, ["pass", "known-issue"].includes(report.verdict) ? 0 : 1)
  return report
}

function temporaryDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), "quartz-audit-"))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

// Optional integration control: AUDIT_FIXTURE_OUTPUT=public node --test tests/site/audit.test.mjs
// Only inject faults into a disposable copy after checking the real fixture build.
if (process.env.AUDIT_FIXTURE_OUTPUT) {
  test("built fixture: positive control, removed route and injected leak", (t) => {
    const source = process.env.AUDIT_FIXTURE_OUTPUT
    assert.equal(run(source, "--fixtures").verdict, "pass")
    const dir = temporaryDirectory(t)
    cpSync(source, dir, { recursive: true })
    for (const [name, failure] of [
      ["alpha", "broken-alias"],
      ["beta", "missing-indexed-route"],
    ]) {
      const article = join(dir, `guides/${name}.html`)
      const body = readFileSync(article)
      rmSync(article)
      assert.equal(run(dir, "--fixtures").failure, failure)
      writeFileSync(article, body)
    }
    assert.equal(run(dir, "--fixtures").verdict, "pass")
    writeFileSync(join(dir, "static/leak.txt"), "NOT_FOR_SITE")
    assert.equal(run(dir, "--fixtures").failure, "withheld-output")
  })
}

// A tiny facsimile of Quartz's output for standalone unit tests.
function site(t, fixtures = true, extra = []) {
  const dir = temporaryDirectory(t)
  function write(path, data) {
    const file = join(dir, path)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, data)
  }
  const slugs = fixtures
    ? [
        "index",
        "guides/index",
        "guides/alpha",
        "guides/beta",
        "notes/gamma",
        "notes/delta",
        "Case/Legacy-Note",
        "best-practices/git-rebase-force-push.vi",
        "resources-hub",
        "tags/systems",
        ...Array.from({ length: 7 }, (_, i) => `guides/lesson-0${i + 1}`),
      ]
    : ["index", "日本語/案内", ...extra]
  const index = {}
  let items = ""
  let urls = ""
  for (const slug of slugs) {
    const content = slug === "guides/alpha" ? "ALPHA_BODY_V1" : "BETA_BODY_V1"
    index[slug] = {
      slug,
      filePath: slug + ".md",
      title: "Alpha",
      content,
      tags: ["systems", "Beginner", "GenAI"],
      links: [],
      date: "2025-02-12T00:00:00Z",
    }
    write(slug + ".html", `<html><body>${content}</body></html>`)
    const url = "https://phdoanh.github.io/blog/" + encodeURI(slug.replace(/index$/, ""))
    items += `<item><link>${url}</link><guid>${url}</guid><description>&lt;p&gt;SENSITIVE_TEXT&lt;/p&gt;</description></item>`
    urls += `<url><loc>${url}</loc></url>`
  }
  for (const page of [
    "404",
    "bookmarks",
    "offline",
    "tags/index",
    "notes/index",
    "tags/GenAI",
    "tags/Beginner",
  ]) {
    write(page + ".html", "<html><body>Page</body></html>")
  }
  if (fixtures) {
    write(
      "old-alpha.html",
      '<link rel="canonical" href="./guides/alpha"><meta http-equiv="refresh" content="0; url=./guides/alpha">',
    )
    write("admin/index.htm", "CMS_ENTRY")
    write("admin/config.yml", "CMS_CONFIG")
  }
  for (const asset of [
    "sw.js",
    "prescript.js",
    "postscript.js",
    "index.css",
    "static/robots.txt",
    "static/favicon.ico",
  ])
    write(asset, "test")
  write("site.webmanifest", '{"name":"Blog"}')
  write("index.xml", `<rss version="2.0"><channel>${items}</channel></rss>`)
  write("sitemap.xml", `<urlset>${urls}</urlset>`)
  write("static/contentIndex.json", JSON.stringify(index))
  return { dir, write, index }
}

test("fixture positives: routes, alias target, feed, index and sitemap", (t) => {
  const { dir, index } = site(t)
  const report = run(dir, "--fixtures")
  assert.equal(report.verdict, "pass", JSON.stringify(report))
  assert.deepEqual(report.index, Object.keys(index).sort())
  assert.deepEqual(report.feed, report.index)
  assert.deepEqual(report.sitemap, report.index)
  assert.deepEqual(report.aliases, { "old-alpha": "guides/alpha" })
  assert.ok(report.routes.includes("404"))
  assert.ok(report.assets.includes("admin/index.htm"))
})

test("negative control: deleting a required generated route fails even with a complete index", (t) => {
  const { dir } = site(t)
  rmSync(join(dir, "bookmarks.html"))
  assert.equal(run(dir, "--fixtures").failure, "missing-route")
})

test("negative control: reject withheld data in arbitrary files and in index text", (t) => {
  const { dir, write, index } = site(t)
  write("static/copy.bin", Buffer.from("\0NOT_FOR_SITE SENSITIVE_TEXT"))
  assert.equal(run(dir, "--fixtures").failure, "withheld-output")
  rmSync(join(dir, "static/copy.bin"))
  index.index.content = "NOT_FOR_SITE SENSITIVE_TEXT"
  write("static/contentIndex.json", JSON.stringify(index))
  assert.equal(run(dir, "--fixtures").failure, "withheld-output")
})

test("negative control: reject forbidden paths even with no marker", (t) => {
  for (const name of [
    "notes/unflagged.html",
    "notes/withheld.html",
    "templates/ignored.html",
    "private/attachment.txt",
  ]) {
    const { dir, write } = site(t)
    write(name, "irrelevant")
    assert.equal(run(dir, "--fixtures").failure, "withheld-output")
  }
  const { dir, write } = site(t)
  write("index.html", '<html><body><a href="./notes/withheld">link</a></body></html>')
  assert.equal(run(dir, "--fixtures").failure, "withheld-output")
})

test("a description-only feed is not full HTML RSS", (t) => {
  const { dir, write } = site(t)
  const rss = readFileSync(join(dir, "index.xml"), "utf8")
  write("index.xml", rss.replace("&lt;p&gt;SENSITIVE_TEXT&lt;/p&gt;", "plain"))
  assert.equal(run(dir, "--fixtures").failure, "missing-rss-html")
})

test("invalid index, incomplete XML and broken alias cannot produce a passing audit", (t) => {
  for (const [name, data] of [
    ["static/contentIndex.json", "{SENSITIVE_TEXT"],
    ["static/contentIndex.json", "{}"],
    ["sitemap.xml", "<urlset></urlset>"],
    ["index.xml", "<rss><channel>"],
    ["old-alpha.html", '<meta http-equiv="refresh" content="0; url=./missing">'],
  ]) {
    const { dir, write } = site(t)
    write(name, data)
    assert.equal(run(dir, "--fixtures").verdict, "fail", name)
  }
})

test("ordinary output has no synthetic requirements; comparison rejects asset drift", (t) => {
  const baseline = site(t, false)
  const candidate = site(t, false)
  const compare = () => run(candidate.dir, "--compare", baseline.dir)
  assert.equal(compare().verdict, "pass")
  candidate.write("static/new.png", "new")
  assert.deepEqual(compare().drift, { assets: { added: ["static/new.png"], removed: [] } })
  assert.equal(compare().verdict, "drift")
  assert.equal(run(candidate.dir, "--fixtures").verdict, "fail")
})

test("only explicit v4 reference mode can report the observed unused Expert tag orphan", (t) => {
  const { dir, write, index } = site(t, false, ["tags/Expert"])
  rmSync(join(dir, "tags/Expert.html"))
  assert.equal(run(dir).failure, "missing-indexed-route")
  const reference = run(dir, "--v4-reference")
  assert.equal(reference.verdict, "known-issue")
  assert.deepEqual(reference.knownIssues, ["missing-indexed-route:tags/Expert"])
  assert.equal(run(dir, "--v4-reference", "--fixtures").failure, "usage")
  index.index.tags.push("Expert")
  write("static/contentIndex.json", JSON.stringify(index))
  assert.equal(run(dir, "--v4-reference").failure, "missing-indexed-route")
  index.index.tags.pop()
  write("static/contentIndex.json", JSON.stringify(index))
  rmSync(join(dir, "日本語/案内.html"))
  assert.equal(run(dir, "--v4-reference").failure, "missing-indexed-route")
})
