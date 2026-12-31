import test from "node:test"
import assert from "node:assert/strict"
import { h } from "preact"
import { render } from "preact-render-to-string"
import { CustomOgImages } from "@quartz-community/og-image"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import Head from "../../quartz/components/Head"
import NotFound from "../../quartz/components/pages/404"
import type { QuartzComponentProps } from "../../quartz/components/types"
import { normalizeFrontmatter } from "../../quartz/plugins/builtins/frontmatter"
import type { QuartzEmitterPluginInstance } from "../../quartz/plugins/types"
import { discussion, withMetadata, withNotFoundCopy } from "./components"
import { excludeRootImage, legacyHeadings } from "./compatibility"

const SiteHead = withMetadata(Head())
function page(slug: string, baseUrl = "example.org/notes") {
  const cfg = { pageTitle: "Notes", locale: "en-US", baseUrl, theme: {} }
  return {
    cfg,
    ctx: { argv: {}, cfg: { configuration: cfg, plugins: { emitters: [] } } },
    fileData: {
      slug,
      relativePath: slug + ".md",
      filePath: slug + ".md",
      frontmatter: { title: "A </script> & 文", lang: "ja", tags: ["beginner"] },
      tagLabels: { beginner: "Beginner" },
      dates: {
        created: new Date("2026-12-30T18:03:00Z"),
        modified: new Date("2025-02-12"),
        published: new Date("2026-12-31"),
      },
      fallbackDates: ["published"],
    },
    externalResources: {
      css: [{ content: "../layout.css?v=42" }],
      js: [{ contentType: "external", loadTime: "beforeDOMReady", src: "../setup.js?v=42" }],
      additionalHead: [h("link", { rel: "alternate", href: "../index.xml" })],
    },
  } as unknown as QuartzComponentProps
}

test("structured data is parseable raw JSON; deep assets, native URLs and feeds survive", () => {
  const html = render(h(SiteHead, page("folder/計算例")))
  const data = JSON.parse(html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1]!)
  assert.equal(data.name, "A </script> & 文")
  assert.equal(data.author.name, "Doanh")
  assert.equal(data.keywords, "Beginner")
  assert.equal(data.inLanguage, "ja")
  assert.equal(data.dateModified, "2025-02-12T00:00:00.000Z")
  assert.equal(data.datePublished, undefined)
  assert.equal(data["@id"], "https://example.org/notes/folder/" + encodeURI("計算例"))
  assert.equal(html.match(/rel="canonical"/g)?.length, 1)
  assert.ok(html.includes(`href="${data["@id"]}"`))
  assert.doesNotMatch(html, /<link rel="canonical" href="[^"]*">/) // Quartz SPA alias sentinel
  assert.equal(html.match(/rel="manifest"/g)?.length, 1)
  for (const path of [
    "site.webmanifest",
    "static/favicon.svg",
    "static/favicon.ico",
    "static/apple-touch-icon.png",
    "static/favicon-96x96.png",
  ]) {
    assert.ok(html.includes(`href="/notes/${path}"`))
  }
  for (const resource of ["layout.css?v=42", "setup.js?v=42", "index.xml"])
    assert.ok(html.includes(resource))
  assert.match(html, /name="blog-root" content="\/notes\/"/)
  assert.match(render(h(SiteHead, page("index", "example.org"))), /name="blog-root" content="\/"/)
})

test("JSON-LD only reports publication dates supplied by the author", () => {
  for (const [raw, expected] of [
    [{ publish: true, updated: "2025-02-12" }, undefined],
    [{ created: "2025-02-10" }, undefined],
    [{ published: "not-a-date" }, undefined],
    [{ date: "2025-01-01" }, "2025-01-01"],
    [{ publishDate: "2025-01-02" }, "2025-01-02"],
    [{ published: "2025-01-03", date: "2025-01-01" }, "2025-01-03"],
  ] as const) {
    const props = page("guides/a")
    const data = props.fileData
    Object.assign(data.frontmatter!, raw)
    normalizeFrontmatter(data.frontmatter!, "Note")
    if (expected) {
      data.dates!.published = new Date(expected + "T00:00:00")
      data.fallbackDates = []
    } else if ("published" in raw) {
      data.dates!.published = new Date(NaN)
      data.fallbackDates = []
    }
    const html = render(h(SiteHead, props))
    const json = JSON.parse(
      html.match(/<script type="application\/ld\+json">(.+?)<\/script>/s)![1]!,
    )
    assert.equal(json.datePublished, expected && data.dates!.published.toISOString())
    assert.equal(json.dateModified, "2025-02-12T00:00:00.000Z")
  }
})

test("native OG preview on the article, site preview on home", () => {
  const og = CustomOgImages({ excludeRoot: true }) as unknown as QuartzEmitterPluginInstance
  excludeRootImage(og)
  for (const [slug, target] of [
    ["index", "static/og-image.png"],
    ["guides/a", "guides/a-og-image.webp"],
  ] as const) {
    const props = page(slug)
    props.ctx.cfg.plugins.emitters.push(og)
    props.externalResources.additionalHead.push(
      ...og.externalResources!(props.ctx)!.additionalHead!,
    )
    const html = render(h(SiteHead, props))
    assert.equal(html.match(/property="og:image"/g)?.length, 1)
    assert.ok(html.includes(`property="og:image" content="https://example.org/notes/${target}"`))
  }
})

test("404 has a directory home link, case recovery script and no article canonical", () => {
  const props = page("404")
  const body = render(h(withNotFoundCopy(NotFound()), props))
  assert.match(body, /href="\/notes\/">Return to Homepage/)
  assert.match(body, /window.location.replace/)
  const html = render(h(SiteHead, props))
  assert.doesNotMatch(html, /rel="canonical"|ld\+json/)
  assert.match(html, /name="robots" content="noindex"/)
})

test("only moved URLs pin an old Giscus term; frontmatter and utility exclusions win", () => {
  const props = page("case/legacy")
  assert.match(render(discussion(props, "case/legacy")!), /data-mapping="url"/)
  const changed = render(discussion(props, "Case/Legacy")!)
  assert.match(changed, /data-mapping="specific"/)
  assert.match(changed, /data-term="https:\/\/example.org\/notes\/Case\/Legacy"/)
  for (const comments of [false, "false"]) {
    props.fileData.frontmatter!.comments = comments
    assert.equal(discussion(props, "Case/Legacy"), null)
  }
  for (const slug of ["404", "offline", "bookmarks"])
    assert.equal(discussion(page(slug), slug), null)
})

test("rendered-heading aliases number repeats, preserve native ids and avoid collisions", () => {
  const tree = fromHtml(
    '<h2 id="a---b">A → B</h2><h2 id="a---b-1">A → <em>B</em></h2><p id="a--b-1"></p><h2 id="計算例">計算例</h2>',
    { fragment: true },
  )
  legacyHeadings(tree)
  const html = toHtml(tree)
  assert.match(html, /id="a---b"><span id="a--b" class="heading-alias">/)
  assert.equal(html.match(/id="a--b-1"/g)?.length, 1)
  assert.equal(html.match(/id="計算例"/g)?.length, 1)
})
