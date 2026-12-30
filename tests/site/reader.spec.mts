import { commits, expect, site, test } from "./browser.mjs"

const alpha = "guides/alpha"
const beta = "guides/beta"
// Hover previews and search results can contain another complete article.
const mainArticle = ".center > article"

test("nested article renders math, code, callouts, dates and curated tags", async ({ page }) => {
  await page.goto(alpha)
  const article = page.locator(mainArticle)
  await expect(page.locator("html")).toHaveAttribute("lang", "ja")
  await expect(page.locator(".article-title")).toHaveText("Alpha")
  await expect(article).toContainText("ALPHA_BODY_V1")
  await expect(article.locator("#計算例")).toBeVisible()
  await expect(article.locator(".katex").first()).toBeVisible()
  await expect(article.locator("pre code")).toBeVisible()
  await expect(article.locator('[data-callout="bell"]')).toBeVisible()
  await expect(article.getByText("External example")).toHaveAttribute("target", "_blank")
  await expect(page.locator(".content-meta")).toContainText(/\d+ min read/)
  await expect(page.locator(".content-meta time")).toHaveText("Feb 12, 2025")
  await expect(page.locator(".page-header .tag-link")).toHaveText(["systems", "Beginner", "GenAI"])
  await expect(page.locator('.breadcrumb-container a[href$="guides/"]')).toBeVisible()
  await expect(page.locator(".recent-li a")).toHaveText([
    "Beta",
    "Lesson 07",
    "Lesson 06",
    "Lesson 05",
    "Lesson 04",
  ])
  await expect(page.locator(".recent-li .tags")).toHaveCount(0)
  await expect(page.locator(".recent-notes > p a")).toHaveAttribute("href", /guides\/$/)
  await expect(page.locator("footer").getByText("Community")).toHaveAttribute("target", "_blank")
})

test("canonical, JSON-LD, manifest and URL-based discussion config", async ({ page, baseURL }) => {
  await page.goto(alpha)
  await expect(page).toHaveTitle("Alpha")
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site + alpha)
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", site + alpha)
  await expect(page.locator('link[rel="manifest"]')).toHaveJSProperty(
    "href",
    baseURL + "site.webmanifest",
  )
  // Known v4 defects, not acceptance criteria for the replacement: the icon
  // resolves under the article folder and script raw text is not valid JSON.
  const icon = page.locator('link[rel="icon"][type="image/svg+xml"]')
  await expect(icon).toHaveJSProperty("href", baseURL + "guides/static/favicon.svg")
  expect((await page.request.get("guides/static/favicon.svg")).status()).toBe(404)
  const json = await page.locator('script[type="application/ld+json"]').innerText()
  expect(() => JSON.parse(json)).toThrow(SyntaxError)
  expect(json).toContain("&quot;@context&quot;")
  const decoded = await page.evaluate(
    (raw) => new DOMParser().parseFromString(raw, "text/html").body.textContent,
    json,
  )
  expect(JSON.parse(decoded!)).toMatchObject({
    "@type": "WebPage",
    "@id": site + alpha,
    inLanguage: "ja",
    author: { name: "Doanh" },
    dateModified: expect.stringMatching(/^2025-02-12/),
  })
  const discussion = page.locator("#comment-box script")
  await expect(discussion).toHaveAttribute("data-repo-id", "R_kgDOPFpROQ")
  await expect(discussion).toHaveAttribute("data-category-id", "DIC_kwDOPFpROc4CsZgE")
  await expect(discussion).toHaveAttribute("data-mapping", "url")
  await expect(discussion).toHaveAttribute("data-input-position", "top")
  await expect(discussion).toHaveAttribute("data-reactions-enabled", "1")
  await expect(discussion).toHaveAttribute("data-theme", site + "static/giscus/light.css")
})

test("responsive contents disclosure, palette persistence and Reading view", async ({
  page,
  isMobile,
}, info) => {
  await page.goto(alpha)
  const html = page.locator("html")
  const toc = page.locator(".toc:visible")
  const toggle = toc.locator(".toc-header")
  await expect(toc).toHaveCount(1)
  await expect(toc.locator('a[href="#overview"]')).toBeVisible()
  await toggle.press("Enter")
  await expect(toggle).toHaveAttribute("aria-expanded", "false")
  await expect(toc.locator(".toc-content")).toHaveClass(/\bcollapsed\b/)
  await toggle.press("Enter")
  await expect(toggle).toHaveAttribute("aria-expanded", "true")
  await expect(page.locator("#dappled-light")).toBeVisible({ visible: !isMobile })
  await expect(html).toHaveAttribute("saved-theme", "light")
  const badge = page.locator('.page-header a[href$="tags/GenAI"]')
  await expect(badge).toHaveCSS("background-color", "rgb(212, 244, 244)")
  await page.screenshot({ path: info.outputPath("alpha-light.png") })
  const theme = page.locator(".darkmode")
  if (isMobile) await theme.tap()
  else await theme.click()
  await expect(html).toHaveAttribute("saved-theme", "dark")
  await page.reload()
  await expect(html).toHaveAttribute("saved-theme", "dark")
  await expect(badge).toHaveCSS("background-color", "rgb(26, 51, 51)")
  await page.screenshot({ path: info.outputPath("alpha-dark.png") })
  const reader = page.locator(".readermode")
  await reader.click()
  await expect(html).toHaveAttribute("reader-mode", "on")
  await expect(reader).toHaveClass(/\bactive\b/)
  await expect(page.locator(mainArticle)).toBeVisible()
  await reader.click()
  await expect(html).toHaveAttribute("reader-mode", "off")
})

test("Explorer discloses only explorable articles and remembers open folders", async ({
  page,
  isMobile,
}) => {
  await page.goto("./")
  const explorer = page.locator(".explorer")
  const folder = explorer.locator(".folder-container").filter({ hasText: /guides/i })
  const entry = explorer.locator('a[data-for="guides/alpha"]')
  if (isMobile) await explorer.locator(".mobile-explorer:not(.hide-until-loaded)").tap()
  await expect(entry).toHaveCount(1)
  await expect(explorer.locator('a[data-for="guides/beta"]')).toHaveCount(0)
  await expect(
    explorer.locator(".folder-outer.open").filter({ has: page.getByText("Alpha") }),
  ).toHaveCount(0)
  await folder.locator(".folder-icon").click()
  await expect(entry).toBeVisible()
  await page.reload()
  if (isMobile) await explorer.locator(".mobile-explorer:not(.hide-until-loaded)").tap()
  await expect(explorer.locator('.folder-outer.open a[data-for="guides/alpha"]')).toBeVisible()
})

test("tag and title search navigate to the Vietnamese note", async ({ page, isMobile }) => {
  await page.goto(alpha)
  await expect(page.locator('.explorer a[data-for="guides/alpha"]')).toHaveCount(1)
  if (isMobile) await page.locator(".search-button").tap()
  else await page.keyboard.press("Control+k")
  const query = page.locator(".search-bar")
  await expect(query).toBeFocused()
  await query.fill("#systems")
  const result = page.locator('.result-card[id="guides/beta"]')
  await expect(result.locator(".match-tag")).toHaveText("#systems")
  await query.fill("Beta")
  await expect(result.locator(".card-title .highlight")).toHaveText(/beta/i)
  await result.click()
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
  await page.reload()
  await expect(page.locator("html")).toHaveAttribute("lang", "vi")
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
})

test("SPA history updates Edit and Share destinations with one copy confirmation", async ({
  page,
}) => {
  // A context-local clipboard substitute avoids changing the host clipboard.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value: string) => sessionStorage.setItem("fixture-copy", value),
      },
    })
  })
  await page.goto(alpha)
  const documentStart = await page.evaluate(() => performance.timeOrigin)
  await page.locator(mainArticle).getByText("Beta", { exact: true }).click()
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
  await expect(page.locator(".edit-page-btn")).toHaveAttribute(
    "href",
    site + "admin/index.htm#/collections/guides/entries/beta",
  )
  await page.locator(".share-button").click()
  const menu = page.locator("#share-dropdown")
  await expect(menu).toBeVisible()
  await expect(menu.locator("a")).toHaveText(["Facebook", "LinkedIn", "Reddit"])
  const payloads = await menu.locator("a").evaluateAll((links) =>
    links.map((link) => {
      const url = new URL(link.getAttribute("href")!)
      return url.searchParams.get("url") ?? url.searchParams.get("u")
    }),
  )
  expect(payloads).toEqual(Array(3).fill(site + beta))
  await menu.locator("#copy-link").click()
  await expect(page.locator(".copy-feedback.active")).toHaveText("Link copied!")
  expect(await page.evaluate(() => sessionStorage.getItem("fixture-copy"))).toBe(site + beta)
  await page.goBack()
  await expect(page.locator(mainArticle)).toContainText("ALPHA_BODY_V1")
  await expect(page.locator(".share-button")).toHaveAttribute("data-url", site + alpha)
  await expect(menu).toHaveCount(1)
})

test("source filename, language suffix and responsive contributor limits", async ({
  page,
  baseURL,
  isMobile,
}) => {
  const path = "best-practices/git-rebase-force-push.vi"
  const authors = Array.from({ length: 22 }, (_, i) => ({
    author: {
      id: i + 1,
      login: "writer-" + i,
      html_url: "https://example.org/writer-" + i,
      avatar_url: baseURL + "static/icon.png?id=" + i,
    },
  }))
  await page.route(commits + "?path=" + path + ".md", (route) =>
    route.fulfill({
      json: [authors[0], ...authors],
      headers: { "Access-Control-Allow-Origin": "*" },
    }),
  )
  await page.goto(path)
  await expect(page.locator(".edit-page-btn")).toHaveAttribute(
    "href",
    site + "admin/index.htm#/collections/best-practices/entries/git-rebase-force-push.vi",
  )
  const people = page.locator(".contributors-container:visible")
  await expect(people.locator("a")).toHaveCount(isMobile ? 20 : 5)
  await expect(people.locator('img[alt="writer-0"]')).toHaveCount(1)
  await expect(people.locator(".contributor-total")).toHaveAttribute(
    "href",
    "https://github.com/PhDoanh/content/blame/main/" + path + ".md",
  )
})

test("contributor service failure leaves the article readable", async ({ page }) => {
  await page.route(commits + "**", (route) => route.abort())
  await page.goto(alpha)
  await expect(page.locator(".contributors-container:visible")).toContainText("Failed to load")
  await expect(page.locator(mainArticle)).toContainText("ALPHA_BODY_V1")
  await expect(page.locator(".readermode")).toBeEnabled()
})

test("two interactive tables keep independent controls and a plain table", async ({ page }) => {
  await page.goto("resources-hub")
  await expect(page.locator(".page-header .tag-link, .edit-page-btn")).toHaveCount(0)
  const tables = page.locator("article .tabulator-container")
  await expect(tables).toHaveCount(2)
  const generic = tables.first()
  const resources = tables.last()
  await expect(generic.locator(".tabulator-row")).toHaveCount(2)
  await expect(page.locator("article table").filter({ hasText: "PLAIN_TABLE" })).toBeVisible()
  const size = resources.locator("select.tabulator-page-size")
  await expect(size).toHaveValue("25")
  await expect(size.locator("option")).toHaveText(["10", "25", "50"])
  await size.selectOption("10")
  await resources.locator('button[data-page="last"]').click()
  await expect(resources).toContainText("Resource 26")
  await size.selectOption("50")
  const title = resources.locator('.tabulator-col[tabulator-field="col0"]')
  // The vendored header filter listens for keyup, not the input event from fill().
  await title.locator(".tabulator-header-filter input").pressSequentially("Resource 01")
  await expect(resources.locator(".tabulator-row")).toHaveCount(1)
  await expect(resources.locator(".tabulator-row a")).toHaveAttribute(
    "href",
    "https://example.org/01",
  )
  await expect(generic.locator(".tabulator-row")).toHaveCount(2)
})

test("unavailable Tabulator script leaves both marked tables readable", async ({ page }) => {
  await page.route("**/tabulator.min.js", (route) => route.abort())
  const blocked = page.waitForEvent("requestfailed", (req) =>
    req.url().endsWith("/tabulator.min.js"),
  )
  await page.goto("resources-hub")
  await blocked
  const tables = page.locator("article table[data-tabulator]:visible")
  await expect(tables).toHaveCount(2)
  await expect(tables.last()).toContainText("Resource 26")
  await expect(page.locator(".tabulator-container")).toHaveCount(0)
})
