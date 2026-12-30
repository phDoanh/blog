// node tests/site/audit.mjs OUTPUT [--fixtures | --v4-reference] [--compare BASELINE_OUTPUT]
// Read-only v4 inventory. Print public identities, never page text or parser errors.
import { lstatSync, readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"

const base = "https://phdoanh.github.io/blog/"
const fixtureNotes = [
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
const forbiddenPath = /(?:^|\/)(?:notes\/(?:withheld|unflagged)\b|templates\/|private\/)/i
const markers = [
  "NOT_FOR_SITE",
  "PRIVATE_ATTACHMENT",
  "UNFLAGGED_BODY",
  "IGNORED_BODY",
  "notes/withheld",
  "notes/unflagged",
  "templates/ignored",
  "private/attachment.txt",
]

class AuditFailure extends Error {}

function check(condition, code) {
  if (!condition) throw new AuditFailure(code)
}

function* files(dir, prefix = "") {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = prefix + entry.name
    if (entry.isDirectory()) yield* files(join(dir, entry.name), path + "/")
    else {
      check(entry.isFile(), "nonregular-output")
      yield path
    }
  }
}

function json(text, code) {
  try {
    return JSON.parse(text)
  } catch {
    throw new AuditFailure(code)
  }
}

// Compare FullSlugs, preserving case and .vi. Quartz uses trailing slashes
// for folder indexes in XML, but full /index keys in the search index.
function slugOf(url) {
  check(url.startsWith(base) && !/[?#]/.test(url), "offsite-or-invalid-url")
  const path = decodeURI(url.slice(base.length))
  return !path || path.endsWith("/") ? path + "index" : path
}

// Match the v4 emitters' fixed format, not arbitrary XML. RSS article HTML
// is escaped. Ignore the channel-level link, which is not a feed item.
function xmlSlugs(xml, rss) {
  const code = rss ? "invalid-feed" : "invalid-sitemap"
  const envelope = rss
    ? /^(?:<\?xml[^>]*>\s*)?<rss\b[^>]*>\s*<channel>([\s\S]*)<\/channel>\s*<\/rss>$/
    : /^<urlset\b[^>]*>([\s\S]*)<\/urlset>$/
  const body = xml.trim().match(envelope)?.[1]
  check(body, code)
  const entries = [...body.matchAll(rss ? /<item>(.*?)<\/item>/gs : /<url>(.*?)<\/url>/gs)]
  const boundaries = body.match(rss ? /<\/?item\b/g : /<\/?url\b/g)
  check(entries.length && boundaries?.length === entries.length * 2, code)
  return entries
    .map(([, item]) => {
      const links = [...item.matchAll(rss ? /<link>([^<]+)<\/link>/g : /<loc>([^<]+)<\/loc>/g)]
      check(links.length === 1, code)
      const url = links[0][1]
      if (rss) {
        check(item.includes(`<guid>${url}</guid>`), code)
        check(/<description>[^<]*&lt;[^<]*&gt;[^<]*<\/description>/.test(item), "missing-rss-html")
      }
      return slugOf(url)
    })
    .sort()
}

function audit(dir, options) {
  const fixtures = options.fixtures
  const knownIssues = []
  check(lstatSync(dir).isDirectory(), "invalid-directory")
  const routes = []
  const redirects = new Map()
  const assets = []
  const read = (path) => readFileSync(join(dir, path), "utf8")
  for (const path of files(dir)) {
    const html = path.endsWith(".html")
    const bytes = fixtures || html ? readFileSync(join(dir, path)) : null
    if (fixtures) {
      check(!forbiddenPath.test(path), "withheld-output")
      check(!markers.some((m) => path.includes(m) || bytes.includes(m)), "withheld-output")
    }
    if (!html) {
      assets.push(path)
      continue
    }
    const slug = path.slice(0, -5)
    routes.push(slug)
    const page = bytes.toString()
    if (/<meta\b[^>]*http-equiv=["']refresh["']/i.test(page)) {
      const href = page.match(/<meta http-equiv="refresh" content="0; url=([^"]+)"/i)?.[1]
      check(href && page.includes(`<link rel="canonical" href="${href}"`), "invalid-alias")
      redirects.set(slug, slugOf(new URL(href, base + path).href))
    } else {
      check(/<body\b/i.test(page) && /<\/body>/i.test(page), "invalid-page")
    }
  }
  const hasPage = (slug) => routes.includes(slug) && !redirects.has(slug)
  check(["index", "404", "bookmarks", "offline"].every(hasPage), "missing-route")
  for (const target of redirects.values()) check(hasPage(target), "broken-alias")
  for (const asset of [
    "index.css",
    "prescript.js",
    "postscript.js",
    "sw.js",
    "site.webmanifest",
    "static/robots.txt",
    "static/favicon.ico",
    "static/contentIndex.json",
    "index.xml",
    "sitemap.xml",
  ]) {
    check(assets.includes(asset) && lstatSync(join(dir, asset)).size, "missing-asset")
  }
  check(json(read("site.webmanifest"), "invalid-manifest")?.name, "invalid-manifest")
  const data = json(read("static/contentIndex.json"), "invalid-index")
  check(data && typeof data === "object" && !Array.isArray(data), "invalid-index")
  const index = Object.keys(data).sort()
  check(index.length, "empty-index")
  for (const key of index) {
    const entry = data[key]
    check(
      entry?.slug === key &&
        typeof entry.filePath === "string" &&
        typeof entry.title === "string" &&
        typeof entry.content === "string" &&
        entry.content.length > 0 &&
        Array.isArray(entry.tags) &&
        Array.isArray(entry.links) &&
        Number.isFinite(Date.parse(entry.date)),
      "invalid-index",
    )
    // Frozen LIVE and DEV: ContentPage skips tags/*, while TagPage
    // only emits descriptions for tags actually assigned to a note.
    if (
      options["v4-reference"] &&
      key === "tags/Expert" &&
      !routes.includes(key) &&
      !Object.values(data).some((note) => note?.tags?.includes("Expert"))
    ) {
      knownIssues.push("missing-indexed-route:tags/Expert")
    } else {
      check(hasPage(key), "missing-indexed-route")
    }
  }
  const sitemap = xmlSlugs(read("sitemap.xml"), false)
  const feed = xmlSlugs(read("index.xml"), true)
  check(
    sitemap.length === index.length && sitemap.every((slug, i) => slug === index[i]),
    "sitemap-mismatch",
  )
  check(
    feed.length === Math.min(30, index.length) &&
      new Set(feed).size === feed.length &&
      feed.every((slug) => index.includes(slug)),
    "feed-mismatch",
  )
  if (fixtures) {
    check(
      index.length === fixtureNotes.length && fixtureNotes.every((slug) => index.includes(slug)),
      "fixture-index",
    )
    check(
      ["tags/index", "tags/Beginner", "tags/GenAI", "notes/index"].every(hasPage),
      "fixture-route",
    )
    check(redirects.get("old-alpha") === "guides/alpha", "fixture-alias")
    check(
      data["guides/alpha"].title === "Alpha" && data["guides/alpha"].tags.includes("systems"),
      "fixture-metadata",
    )
    for (const [slug, marker] of [
      ["guides/alpha", "ALPHA_BODY_V1"],
      ["guides/beta", "BETA_BODY_V1"],
    ]) {
      check(
        data[slug].content.includes(marker) && read(slug + ".html").includes(marker),
        "fixture-body",
      )
    }
    check(
      read("admin/index.htm").includes("CMS_ENTRY") &&
        read("admin/config.yml").includes("CMS_CONFIG"),
      "fixture-cms",
    )
  }
  const aliases = Object.fromEntries([...redirects].sort())
  return {
    routes: routes.sort(),
    index,
    feed,
    sitemap,
    aliases,
    assets: assets.sort(),
    knownIssues,
  }
}

// Compare identities, not generated timestamps, DOM text or pixel data.
function compare(before, after) {
  const drift = {}
  const entries = (value) =>
    new Set(
      Array.isArray(value) ? value : Object.entries(value).map(([from, to]) => `${from} -> ${to}`),
    )
  for (const key of Object.keys(before)) {
    const a = entries(before[key])
    const b = entries(after[key])
    const added = [...b].filter((x) => !a.has(x))
    const removed = [...a].filter((x) => !b.has(x))
    if (added.length || removed.length) drift[key] = { added, removed }
  }
  return drift
}

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      fixtures: { type: "boolean" },
      "v4-reference": { type: "boolean" },
      compare: { type: "string" },
    },
  })
  check(positionals.length === 1 && !(values.fixtures && values["v4-reference"]), "usage")
  const result = audit(positionals[0], values)
  const drift = values.compare === undefined ? {} : compare(audit(values.compare, values), result)
  const verdict = Object.keys(drift).length
    ? "drift"
    : result.knownIssues.length
      ? "known-issue"
      : "pass"
  console.log(JSON.stringify({ verdict, ...result, drift }, null, 2))
  if (verdict === "drift") process.exitCode = 1
} catch (error) {
  const failure =
    error instanceof AuditFailure ? error.message : "unreadable-output-or-invalid-arguments"
  console.log(JSON.stringify({ verdict: "fail", failure }))
  process.exitCode = 1
}
