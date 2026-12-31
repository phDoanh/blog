// Run offline: node tests/site/v5-output.mjs V4_OUTPUT V5_OUTPUT
// Compare clean builds from identical, separately reviewed inputs. Exit 1 on any gap.
// Counts only: never print paths, page content or parser diagnostics. This checks
// static output, not eligibility at source, browser navigation or live integrations.
import { lstatSync, readFileSync, readdirSync } from "node:fs"
import { join, relative } from "node:path"
import { fromHtml } from "hast-util-from-html"
import { visit } from "unist-util-visit"

const base = "https://phdoanh.github.io/blog/"
const prefix = new URL(base).pathname
const errors = {}
const report = { matchedSources: 0, aliases: 0, caseRedirects: 0, headings: 0 }
function check(ok, code) {
  if (!ok) errors[code] = (errors[code] ?? 0) + 1
  return ok
}

function json(bytes, code) {
  try {
    const value = JSON.parse(bytes)
    if (value && typeof value === "object" && !Array.isArray(value)) return value
  } catch {
    // JSON syntax errors can include snippets of unpublished text.
  }
  check(false, code)
  return {}
}

function local(url) {
  if (url?.href.startsWith(base)) return decodeURIComponent(url.pathname.slice(prefix.length))
}
function route(path) {
  return path?.replace(/\.html$/, "").replace(/(^|\/)$/, "$1index")
}

function parsePage(bytes, slug) {
  // Exercise a deep unknown URL for 404 resources, not the physical /404 file.
  const path = slug === "404" ? "unknown/nested/path" : slug.replace(/(^|\/)index$/, "$1")
  const url = new URL(path, base)
  const ids = new Map()
  const headings = []
  const links = []
  const manifests = []
  const icons = []
  const canonical = []
  const refresh = []
  let body, article, listing, hash
  visit(fromHtml(bytes.toString()), "element", ({ tagName, properties: p, children }) => {
    if (tagName === "body") body = p.dataSlug
    if (tagName === "article") article = children.length > 0
    // v4 generated tags/folders have an empty article followed by a listing.
    if (p.className?.includes("page-listing")) listing = true
    if (p.id) {
      ids.set(p.id, (ids.get(p.id) ?? 0) + 1)
      if (/^h[1-6]$/.test(tagName)) headings.push(p.id)
    }
    if (tagName === "a" && p.href) links.push(URL.parse(p.href, url))
    if (tagName === "link") {
      const target = local(URL.parse(p.href, url))
      if (p.rel?.includes("manifest")) manifests.push(target)
      if (p.rel?.includes("icon") || p.rel?.includes("apple-touch-icon")) icons.push(target)
      if (p.rel?.includes("canonical")) canonical.push(route(target))
    }
    if (tagName === "meta" && String(p.httpEquiv).toLowerCase() === "refresh") {
      const href = p.content?.match(/^0;\s*url=(.+)$/i)?.[1]
      refresh.push(href && route(local(URL.parse(href, url))))
    }
    if (tagName === "script" && children[0]?.value?.includes("location.hash")) hash = true
  })
  if (refresh.length) {
    const [to] = refresh
    check(
      refresh.length === 1 && to && canonical.length === 1 && canonical[0] === to,
      "invalidRedirect",
    )
    return { redirect: true, to, hash }
  }
  check(body === slug && (article || listing), "invalidPage")
  return { ids, headings, links, manifests, icons, canonical, article }
}

function snapshot(root) {
  const files = new Map()
  const pages = new Map()
  const forbidden =
    /(?:^|\/)(?:private|templates|\.obsidian|\.github|_infio_prompts|\.infio_json_db|notes\/(?:withheld|unflagged))\b|\.md$/i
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
  if (!lstatSync(root).isDirectory()) throw new Error()
  for (const item of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (item.isDirectory()) continue
    if (!item.isFile()) throw new Error()
    const full = join(item.parentPath, item.name)
    const name = relative(root, full).replaceAll("\\", "/")
    const bytes = readFileSync(full)
    check(
      !forbidden.test(name) && !markers.some((m) => bytes.includes(m) || name.includes(m)),
      "privacy",
    )
    files.set(name, bytes)
    if (name.endsWith(".html")) {
      const slug = name.slice(0, -5)
      pages.set(slug, parsePage(bytes, slug))
    }
  }
  const index = json(files.get("static/contentIndex.json"), "invalidIndex")
  const sources = new Map()
  check(Object.keys(index).length, "invalidIndex")
  for (const [slug, entry] of Object.entries(index)) {
    if (
      !check(
        entry?.slug === slug &&
          typeof entry.filePath === "string" &&
          entry.filePath.endsWith(".md") &&
          !sources.has(entry.filePath) &&
          typeof entry.title === "string" &&
          typeof entry.content === "string" &&
          entry.content.trim() &&
          Array.isArray(entry.tags) &&
          Array.isArray(entry.links) &&
          Number.isFinite(Date.parse(entry.date)),
        "invalidIndex",
      )
    )
      continue
    sources.set(entry.filePath, entry)
  }
  // Resolve only a direct alias to a real document. Reject loops and redirect chains.
  const document = (slug) => !pages.get(slug)?.redirect && pages.get(slug)
  const resolve = (slug) => (pages.get(slug)?.redirect ? pages.get(slug).to : slug)
  for (const p of pages.values()) if (p.redirect) check(document(p.to), "invalidRedirect")
  return { files, pages, sources, index, document, resolve }
}

function compare(old, next) {
  report.v4Routes = old.pages.size
  report.v5Routes = next.pages.size
  report.v4Sources = old.sources.size
  report.v5Sources = next.sources.size
  // Report the indexed v4 orphan independently. Its URL must still resolve on v5.
  const orphans = [...old.sources.values()].filter((e) => !old.document(e.slug))
  report.v4IndexOrphans = orphans.length
  // KF-05 is a recorded v4-only defect, never an exception for the candidate.
  check(
    orphans.every((e) => e.slug === "tags/Expert" && !old.pages.has(e.slug)),
    "invalidBaseline",
  )
  for (const slug of ["index", "404", "bookmarks", "offline"])
    check(old.document(slug), "invalidBaseline")
  const expected = new Map()
  for (const [file, entry] of old.sources) {
    const current = next.sources.get(file)
    if (!check(current, "missingSources")) continue
    report.matchedSources++
    check(Date.parse(entry.date) === Date.parse(current.date), "changedDates")
    expected.set(entry.slug, current.slug)
  }
  for (const [file, entry] of next.sources) {
    check(old.sources.has(file), "unexpectedSources")
    check(next.document(entry.slug)?.article, "missingIndexedPages")
  }
  const allowed = new Set()
  for (const slug of new Set([...old.pages.keys(), ...expected.keys()])) {
    const original = old.resolve(slug)
    const target = expected.get(original) ?? original.toLowerCase()
    allowed.add(slug)
    allowed.add(target)
    if (old.pages.get(slug)?.redirect) report.aliases++
    if (!check(next.pages.has(slug), "missingRoutes")) continue
    if (!check(next.resolve(slug) === target && next.document(target), "wrongDestination")) continue
    if (slug !== target && slug.toLowerCase() === target) report.caseRedirects++
    const page = next.document(target)
    for (const id of old.document(slug)?.headings ?? []) {
      report.headings++
      check(page.ids.get(id) === 1, "missingHeadings")
    }
  }
  for (const slug of next.pages.keys()) check(allowed.has(slug), "unexpectedRoutes")
}

function assets(old, site) {
  const { files } = site
  const unchanged = (name) =>
    files.get(name)?.length && old.files.has(name) && files.get(name).equals(old.files.get(name))
  check([...files.keys()].filter((name) => name.startsWith("admin/")).length === 2, "cms")
  for (const name of ["admin/index.htm", "admin/config.yml"]) {
    check(unchanged(name), "cms")
  }
  check(files.get("sw.js")?.length, "worker")
  check(files.get("static/robots.txt")?.length, "robots")
  const name = "site.webmanifest"
  const manifest = json(files.get(name), "manifestJson")
  const asset = (src) => local(URL.parse(src, base + name))
  check(
    manifest.name &&
      asset(manifest.start_url) === "" &&
      asset(manifest.scope ?? "./") === "" &&
      Array.isArray(manifest.icons) &&
      manifest.icons.length &&
      [...manifest.icons, ...(manifest.screenshots ?? [])].every(
        (icon) => files.get(asset(icon.src))?.length,
      ),
    "manifest",
  )
  for (const [slug, p] of site.pages) {
    if (p.redirect) {
      check(p.hash, "redirectHash")
      continue
    }
    if (slug !== "404") check(p.canonical.length === 1 && p.canonical[0] === slug, "canonical")
    check(p.manifests.length === 1 && p.manifests[0] === name, "manifestLinks")
    check(p.icons.includes("static/favicon.ico") && p.icons.every(unchanged), "favicon")
    for (const url of p.links) {
      const path = local(url)
      if (path === undefined || (files.has(path) && !path.endsWith(".html"))) continue
      const slug = route(path)
      const destination =
        !site.pages.has(slug) && !path.endsWith("/") && !path.endsWith(".html")
          ? path + "/index"
          : slug
      const target = site.document(site.resolve(destination))
      check(
        target && (!url.hash || target.ids.has(decodeURIComponent(url.hash.slice(1)))),
        "brokenLocalLinks",
      )
    }
  }
}

// Match Quartz's fixed XML envelopes and escaped HTML, not general-purpose XML.
// Validate every GUID/body and newest-first date against the candidate index.
function feeds({ files, index }) {
  const map = files.get("sitemap.xml")?.toString().trim() ?? ""
  const rss = files.get("index.xml")?.toString().trim() ?? ""
  const entries = Object.values(index).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
  const slugs = [
    ...map.matchAll(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>\s*<\/url>/g),
  ].map(([, url, date]) => {
    const slug = route(local(URL.parse(url)))
    check(Date.parse(index[slug]?.date) === Date.parse(date), "sitemap")
    return slug
  })
  report.sitemap = slugs.length
  check(
    /^<urlset\b[^>]*>.*<\/urlset>$/s.test(map) &&
      new Set(slugs).size === entries.length &&
      slugs.length === entries.length &&
      map.match(/<url>/g)?.length === slugs.length,
    "sitemap",
  )
  const seen = new Set()
  const items = [...rss.matchAll(/<item>(.*?)<\/item>/gs)]
  report.rss = items.length
  check(
    /^(?:<\?xml[^>]*>\s*)?<rss\b[^>]*>\s*<channel>.*<\/channel>\s*<\/rss>$/s.test(rss) &&
      items.length === Math.min(30, entries.length) &&
      rss.match(/<item>/g)?.length === items.length,
    "rss",
  )
  for (const [i, [, body]] of items.entries()) {
    const url = body.match(/<link>([^<]+)<\/link>/)?.[1]
    const slug = route(local(URL.parse(url)))
    const entry = index[slug]
    const date = Date.parse(entry?.date)
    check(
      entry &&
        !seen.has(slug) &&
        body.includes("<guid>" + url + "</guid>") &&
        date === Date.parse(entries[i]?.date) &&
        body.includes("<pubDate>" + new Date(date).toUTCString() + "</pubDate>"),
      "rss",
    )
    const description = body.match(/<description>(.*?)<\/description>/s)?.[1]
    check(
      entry?.richContent?.includes("&lt;") && description?.includes(entry.richContent),
      "rssHtml",
    )
    seen.add(slug)
  }
}

try {
  if (check(process.argv.length === 4, "usage")) {
    const old = snapshot(process.argv[2])
    const next = snapshot(process.argv[3])
    compare(old, next)
    assets(old, next)
    feeds(next)
  }
} catch {
  check(false, "invalidOutput")
}
const fail = Object.keys(errors).length > 0
console.log(JSON.stringify({ verdict: fail ? "fail" : "pass", ...report, errors }, null, 2))
if (fail) process.exitCode = 1
