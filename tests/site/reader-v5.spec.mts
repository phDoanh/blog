import { commits, expect, site, test } from "./browser.mjs"

// V5 candidate only. reader.spec.mts records the v4 defects and remains the reference.
const alpha = "guides/alpha"
const beta = "guides/beta"
// Hover previews and search results can contain another complete article.
const mainArticle = "main.center > article"
const lessons = ["Lesson 07", "Lesson 06", "Lesson 05", "Lesson 04"]
const peopleSelector = ".contributors-container:visible"

test("nested article renders math, code, callouts, dates and curated tags", async ({
  page,
  baseURL,
}) => {
  await page.goto(alpha)
  const article = page.locator(mainArticle)
  await expect(page.locator("html")).toHaveAttribute("lang", "ja")
  await expect(page.locator(".article-title")).toHaveText("Alpha")
  await expect(article).toContainText("ALPHA_BODY_V1")
  await expect(article.locator("#計算例")).toBeVisible()
  await expect(article.locator(".katex").first()).toBeVisible()
  const code = article.locator('pre code[data-language="js"]')
  await expect(code).toBeVisible()
  await expect(code.locator('[data-token-type="keyword"]')).toHaveText("const")
  await expect(article.getByText("Beta", { exact: true })).toHaveJSProperty("href", baseURL + beta)
  await expect(article.locator('[data-callout="bell"]')).toBeVisible()
  await expect(article.getByText("External example")).toHaveAttribute("target", "_blank")
  await expect(page.locator(".content-meta")).toContainText(/\d+ min read/)
  await expect(page.locator(".content-meta time")).toHaveText("Feb 12, 2025")
  await expect(page.locator(".page-header .tag-link")).toHaveText(["systems", "Beginner", "GenAI"])
  await expect(page.locator('.breadcrumb-container a[href$="guides/"]')).toBeVisible()
  await expect(page.locator(".recent-li a")).toHaveText(["Beta", ...lessons])
  await expect(page.locator(".recent-li .tags")).toHaveCount(0)
  const more = page.locator(".recent-notes > p a")
  await expect(more).toHaveJSProperty("href", baseURL + "guides/")
  const community = page.locator("footer").getByText("Community")
  await expect(community).toHaveAttribute("target", "_blank")
  await expect(community).toHaveAttribute("href", "https://www.facebook.com/techiesGarden")
  await more.click()
  await expect(page).toHaveURL("guides/")
  await expect(
    page.locator('main.center > [data-quartz-plugin="folder-page"] > article'),
  ).toContainText("Short examples for practicing with small data sets.")
  await expect(page.locator(".edit-page-btn")).toHaveCount(0)
})

test("canonical, JSON-LD, manifest and URL-based discussion config", async ({ page, baseURL }) => {
  await page.goto(alpha)
  await expect(page).toHaveTitle("Alpha")
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site + alpha)
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", site + alpha)
  await expect(page.locator('meta[name="author"]')).toHaveAttribute("content", "Doanh")
  const preview = alpha + "-og-image.webp"
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", site + preview)
  const image = await page.request.get(preview, { maxRedirects: 0 })
  expect(image.status()).toBe(200)
  expect(image.headers()["content-type"]).toBe("image/webp")

  const manifestURL = baseURL + "site.webmanifest"
  const manifest = page.locator('link[rel="manifest"]')
  await expect(manifest).toHaveCount(1)
  await expect(manifest).toHaveJSProperty("href", manifestURL)
  const response = await page.request.get(manifestURL, { maxRedirects: 0 })
  expect(response.status()).toBe(200)
  const app = await response.json()
  expect(app).toMatchObject({ name: "BlogbyD", display: "standalone" })
  expect(new URL(app.start_url, manifestURL).href).toBe(baseURL)
  expect(new URL(app.scope, manifestURL).href).toBe(baseURL)
  expect(app.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(["192x192", "512x512"])
  for (const asset of [...app.icons, ...app.screenshots]) {
    const path = new URL(asset.src, manifestURL).href
    expect(path.startsWith(baseURL + "static/")).toBe(true)
    const file = await page.request.get(path, { maxRedirects: 0 })
    expect(file.status()).toBe(200)
    expect(file.headers()["content-type"]).toBe("image/png")
    const png = await file.body()
    // The PNG IHDR contains the encoded dimensions, not the display size.
    expect(png.toString("ascii", 12, 16)).toBe("IHDR")
    expect(asset.sizes).toBe(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`)
  }

  for (const [selector, name] of [
    ['link[rel="icon"][type="image/svg+xml"]', "favicon.svg"],
    ['link[rel="icon"][type="image/png"]', "favicon-96x96.png"],
    ['link[rel="shortcut icon"]', "favicon.ico"],
    ['link[rel="apple-touch-icon"]', "apple-touch-icon.png"],
  ]) {
    const url = baseURL + "static/" + name
    await expect(page.locator(selector)).toHaveJSProperty("href", url)
    const icon = await page.request.get(url, { maxRedirects: 0 })
    expect(icon.status(), name).toBe(200)
    expect(icon.headers()["content-type"]).toMatch(/^image\//)
  }

  // Script elements contain raw text; consumers must not need an HTML decoder.
  const json = page.locator('script[type="application/ld+json"]')
  await expect(json).toHaveCount(1)
  expect(JSON.parse((await json.textContent())!)).toMatchObject({
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": site + alpha,
    url: site + alpha,
    inLanguage: "ja",
    author: { name: "Doanh" },
    dateModified: expect.stringMatching(/^2025-02-12/),
    datePublished: expect.stringMatching(/^2025-01-01/),
  })
  const discussion = page.locator("#comment-box script")
  await expect(discussion).toHaveAttribute("data-repo", "PhDoanh/blog")
  await expect(discussion).toHaveAttribute("data-category", "Announcements")
  await expect(discussion).toHaveAttribute("data-repo-id", "R_kgDOPFpROQ")
  await expect(discussion).toHaveAttribute("data-category-id", "DIC_kwDOPFpROc4CsZgE")
  await expect(discussion).toHaveAttribute("data-mapping", "url")
  await expect(discussion).toHaveAttribute("data-input-position", "top")
  await expect(discussion).toHaveAttribute("data-reactions-enabled", "1")
  await expect(discussion).toHaveAttribute("data-theme", site + "static/giscus/light.css")
})

test("alias and mixed-case entry preserve the original heading and source identity", async ({
  page,
}) => {
  await page.goto("old-alpha#計算例")
  await expect(page).toHaveURL(alpha + "#" + encodeURIComponent("計算例"))
  const article = page.locator(mainArticle)
  await expect(article).toContainText("ALPHA_BODY_V1")
  await expect(article.locator("h2#計算例:target")).toHaveText("計算例")
  await expect(page.locator('.toc:visible a[href="#計算例"]')).toHaveText("計算例")

  const legacy = "Case/Legacy-Note"
  const paths: (string | null)[] = []
  page.on("request", (request) => {
    const url = new URL(request.url())
    if (url.origin + url.pathname === commits) paths.push(url.searchParams.get("path"))
  })
  await page.goto(legacy + "#original-heading")
  await expect(page).toHaveURL("case/legacy-note#original-heading")
  await expect(article.locator("h2#original-heading:target")).toHaveText("Original heading")
  await expect(article).toContainText("This heading preserves a mixed-case path")
  await expect(page.locator(".edit-page-btn")).toHaveAttribute(
    "href",
    site + "admin/index.htm#/collections/Case/entries/Legacy-Note",
  )
  await expect(page.locator(peopleSelector)).toHaveText("Not found")
  expect(paths).toEqual([legacy + ".md"])
  const discussion = page.locator("#comment-box script")
  await expect(discussion).toHaveAttribute("data-mapping", "specific")
  await expect(discussion).toHaveAttribute("data-term", site + legacy)
})

test("legacy tag URLs lead to the matching v5 lists, not a generic shell", async ({
  page,
  baseURL,
}) => {
  for (const tag of ["Beginner", "GenAI"]) {
    await page.goto("tags/" + tag)
    const slug = "tags/" + tag.toLowerCase()
    await expect(page).toHaveURL(slug)
    await expect(page.locator("body")).toHaveAttribute("data-slug", slug)
    await expect(
      page.locator("main .section-li").getByText("Alpha", { exact: true }),
    ).toHaveJSProperty("href", baseURL + alpha)
    await expect(page.locator('main .section-li a[href$="tags/explorable"]:visible')).toHaveCount(0)
    await expect(page.locator(".edit-page-btn")).toHaveCount(0)
  }
})

test("nested missing route serves a real 404 with a working return to the blog", async ({
  page,
  baseURL,
}) => {
  const missing = await page.goto("guides/no-such-fixture")
  expect(missing?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "Page Not Found!" })).toBeVisible()
  await expect(page.getByText("Either this page is private or doesn't exist.")).toBeVisible()
  const home = page.getByRole("link", { name: "Return to Homepage" })
  await expect(home).toHaveJSProperty("href", baseURL)
  await home.click()
  await expect(page).toHaveURL("./")
  await expect(page.locator(mainArticle)).toContainText("Resources Hub")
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
  const badge = page.locator('.page-header a[href$="tags/genai"]')
  const level = page.locator('.page-header a[href$="tags/beginner"]')
  await expect(level).toHaveCSS("background-color", "rgb(227, 240, 255)")
  await expect(badge).toHaveCSS("background-color", "rgb(212, 244, 244)")
  await page.screenshot({ path: info.outputPath("alpha-light.png") })
  const theme = page.locator(".darkmode")
  if (isMobile) await theme.tap()
  else await theme.click()
  await expect(html).toHaveAttribute("saved-theme", "dark")
  await expect(page.locator("#comment-box script")).toHaveAttribute(
    "data-theme",
    site + "static/giscus/dark.css",
  )
  await page.reload()
  await expect(level).toHaveCSS("background-color", "rgb(26, 35, 51)")
  await expect(html).toHaveAttribute("saved-theme", "dark")
  await expect(badge).toHaveCSS("background-color", "rgb(26, 51, 51)")
  await page.screenshot({ path: info.outputPath("alpha-dark.png") })
  const reader = page.locator(".readermode")
  await reader.click()
  await expect(html).toHaveAttribute("reader-mode", "on")
  await expect(reader).toHaveClass(/\bactive\b/)
  await expect(reader).toHaveAttribute("aria-pressed", "true")
  await expect(page.locator(mainArticle)).toBeVisible()
  await reader.click()
  await expect(html).toHaveAttribute("reader-mode", "off")
  await expect(reader).toHaveAttribute("aria-pressed", "false")
})

test("Explorer discloses only explorable articles and remembers open folders", async ({
  page,
  isMobile,
}) => {
  await page.goto("./")
  const explorer = page.locator(".explorer")
  const folder = explorer.locator(".folder-container").filter({ hasText: /guides/i })
  const entry = explorer.locator('a[href$="guides/alpha"]')
  if (isMobile) await explorer.locator(".mobile-explorer:not(.hide-until-loaded)").tap()
  await expect(entry).toHaveCount(1)
  await expect(entry).toHaveAttribute("data-path", "guides/alpha.md")
  await expect(explorer.locator('a[href$="guides/beta"]')).toHaveCount(0)
  await expect(
    explorer.locator(".folder-outer.open").filter({ has: page.getByText("Alpha") }),
  ).toHaveCount(0)
  await folder.locator(".folder-icon").click()
  await expect(entry).toBeVisible()
  await page.reload()
  if (isMobile) await explorer.locator(".mobile-explorer:not(.hide-until-loaded)").tap()
  await expect(explorer.locator('.folder-outer.open a[href$="guides/alpha"]')).toBeVisible()
})

test("tag and title search navigate to the Vietnamese note", async ({ page, isMobile }) => {
  await page.goto(alpha)
  await expect(page.locator('.explorer a[href$="guides/alpha"]')).toHaveCount(1)
  if (isMobile) await page.locator(".search-button").tap()
  else await page.keyboard.press("Control+k")
  const query = page.locator(".search-bar")
  await expect(query).toBeFocused()
  await query.fill("Alpha")
  await expect(page.locator('.result-card[id="guides/alpha"] .card-title .highlight')).toHaveText(
    /alpha/i,
  )
  await query.fill("UNFLAGGED_BODY")
  await expect(page.locator(".result-card.no-match")).toBeVisible()
  await query.fill("#systems")
  const result = page.locator('.result-card[id="guides/beta"]')
  await expect(result.locator(".match-tag")).toHaveText("#systems")
  await query.fill("Beta")
  await expect(result.locator(".card-title .highlight")).toHaveText(/beta/i)
  await result.click()
  await expect(page).toHaveURL(beta)
  await expect(page.locator("html")).toHaveAttribute("lang", "vi")
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
  await expect(page.locator(".recent-li a")).toHaveText(["Alpha", ...lessons])
  await expect(page.locator(".recent-li .tags")).toHaveCount(0)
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
        writeText: async (value: string) => {
          const copies = JSON.parse(sessionStorage.getItem("fixture-copies") ?? "[]")
          sessionStorage.setItem("fixture-copies", JSON.stringify([...copies, value]))
        },
      },
    })
  })
  await page.goto(alpha)
  const documentStart = await page.evaluate(() => performance.timeOrigin)
  await page.locator(mainArticle).getByText("Beta", { exact: true }).click()
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", site + beta)
  await expect(page.locator("#comment-box script")).toHaveAttribute("data-mapping", "url")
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
  expect(await page.evaluate(() => sessionStorage.getItem("fixture-copies"))).toBe(
    JSON.stringify([site + beta]),
  )
  await page.goBack()
  await expect(page.locator(mainArticle)).toContainText("ALPHA_BODY_V1")
  await expect(page.locator(".share-button")).toHaveAttribute("data-url", site + alpha)
  await expect(menu).toHaveCount(1)
  await page.goForward()
  await expect(page.locator(mainArticle)).toContainText("BETA_BODY_V1")
  await expect(page.locator(".share-button")).toHaveAttribute("data-url", site + beta)
  await expect(menu).toHaveCount(1)
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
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
  const requests: (string | null)[] = []
  const release = Promise.withResolvers<void>()
  await page.route(commits + "**", async (route) => {
    requests.push(new URL(route.request().url()).searchParams.get("path"))
    await release.promise
    return route.fulfill({
      json: [authors[0], ...authors],
      headers: { "Access-Control-Allow-Origin": "*" },
    })
  })
  try {
    await page.goto(path, { waitUntil: "domcontentloaded" })
    await expect.poll(() => requests).toEqual([path + ".md"])
    await expect(page.locator("html")).toHaveAttribute("lang", "vi")
    await expect(page.locator(mainArticle)).toContainText("Kiểm tra lịch sử")
    await expect(page.locator(".readermode")).toBeEnabled()
  } finally {
    release.resolve()
  }
  await expect(page.locator(".edit-page-btn")).toHaveAttribute(
    "href",
    site + "admin/index.htm#/collections/best-practices/entries/git-rebase-force-push.vi",
  )
  const people = page.locator(peopleSelector)
  await expect(people.locator("a")).toHaveCount(isMobile ? 20 : 5)
  await expect(people.locator('img[alt="writer-0"]')).toHaveCount(1)
  await expect(people.locator(".contributor-total")).toHaveText(isMobile ? "+3" : "+18")
  await expect(people.locator(".contributor-total")).toHaveAttribute(
    "href",
    "https://github.com/PhDoanh/content/blame/main/" + path + ".md",
  )
  expect(requests).toEqual([path + ".md"])
  for (const [file, marker] of [
    ["admin/index.htm", "CMS_ENTRY"],
    ["admin/config.yml", "CMS_CONFIG"],
  ]) {
    const response = await page.request.get(file, { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    expect(await response.text()).toContain(marker)
  }
})

test("contributor service failure leaves the article readable", async ({ page }) => {
  await page.route(commits + "**", (route) => route.abort())
  await page.goto(alpha)
  await expect(page.locator(peopleSelector)).toContainText("Failed to load")
  await expect(page.locator(mainArticle)).toContainText("ALPHA_BODY_V1")
  await expect(page.locator(".readermode")).toBeEnabled()
})

test("two interactive tables keep independent controls and a plain table", async ({
  page,
  isMobile,
}) => {
  await page.goto("resources-hub")
  await expect(page.locator(".page-header .tag-link, .edit-page-btn")).toHaveCount(0)
  const tables = page.locator("article .tabulator-container")
  await expect(tables).toHaveCount(2)
  const generic = tables.first()
  const resources = tables.last()
  await expect(generic.locator(".tabulator-row")).toHaveCount(2)
  const firstRow = generic.locator(".tabulator-row").first()
  await expect(firstRow).toContainText("Boxes")
  const item = generic.locator('.tabulator-col[tabulator-field="col0"]')
  await expect(item).toHaveAttribute("aria-sort", "ascending")
  await item.locator(".tabulator-col-title").click()
  await expect(item).toHaveAttribute("aria-sort", "descending")
  await expect(firstRow).toContainText("Marbles")
  await expect(page.locator("article table").filter({ hasText: "PLAIN_TABLE" })).toBeVisible()
  const size = resources.locator("select.tabulator-page-size")
  await expect(size).toHaveValue("25")
  await expect(size.locator("option")).toHaveText(["10", "25", "50"])
  const pages = resources.locator(".tabulator-pages button")
  await expect(pages).toHaveCount(2)
  await size.selectOption("10")
  await expect(pages).toHaveCount(3)
  await resources.locator('button[data-page="last"]').click()
  await expect(resources).toContainText("Resource 26")
  await size.selectOption("50")
  await expect(pages).toHaveCount(1)
  const title = resources.locator('.tabulator-col[tabulator-field="col0"]')
  // The vendored header filter listens for keyup, not the input event from fill().
  await title.locator(".tabulator-header-filter input").pressSequentially("Resource 01")
  await expect(resources.locator(".tabulator-row")).toHaveCount(1)
  await expect(resources.locator(".tabulator-row a")).toHaveAttribute(
    "href",
    "https://example.org/01",
  )
  if (isMobile) {
    const row = resources.locator(".tabulator-row")
    await row.locator(".tabulator-responsive-collapse-toggle").tap()
    await expect(row.locator(".tabulator-responsive-collapse")).toContainText("Counting examples")
  }
  await expect(generic.locator(".tabulator-row")).toHaveCount(2)
  await expect(firstRow).toContainText("Marbles")
})

test("Hub loads Tabulator only on demand and remounts both tables after SPA return", async ({
  page,
}) => {
  const libraries: string[] = []
  page.on("request", (request) => {
    if (request.url().endsWith("/tabulator.min.js")) libraries.push(request.url())
  })
  await page.goto("./")
  const documentStart = await page.evaluate(() => performance.timeOrigin)
  const hub = page.locator(mainArticle).getByText("Resources Hub", { exact: true })
  await expect(hub).toBeVisible()
  await expect(page.locator(".edit-page-btn")).toHaveCount(0)
  expect(libraries).toHaveLength(0)
  await hub.click()
  await expect(page).toHaveURL("resources-hub")
  const tables = page.locator(mainArticle + " .tabulator-container")
  await expect(tables).toHaveCount(2)
  expect(libraries).toHaveLength(1)
  const resources = tables.last()
  const size = resources.locator("select.tabulator-page-size")
  const title = resources.locator('.tabulator-col[tabulator-field="col0"]')
  const filter = title.locator(".tabulator-header-filter input")
  await size.selectOption("10")
  await filter.pressSequentially("Resource 02")
  await expect(resources.locator(".tabulator-row")).toHaveCount(1)
  await page.goBack()
  await expect(hub).toBeVisible()
  await expect(tables).toHaveCount(0)
  await page.goForward()
  await expect(tables).toHaveCount(2)
  await expect(size).toHaveValue("25")
  await expect(resources.locator(".tabulator-pages button")).toHaveCount(2)
  await expect(filter).toHaveValue("")
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart)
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
  await expect(tables.first()).toContainText("Marbles")
  await expect(tables.last()).toContainText("Resource 26")
  await expect(page.locator("article table").filter({ hasText: "PLAIN_TABLE" })).toBeVisible()
  await expect(page.locator(".tabulator-container")).toHaveCount(0)
})
