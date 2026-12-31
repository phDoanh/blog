import { readFile } from "node:fs/promises"
import { expect, test } from "./browser.mjs"

const alpha = "guides/alpha"
const key = "quartz-reader-v1"

test("Reading position survives a fresh visit but never overrides a fragment or completion", async ({
  page,
}) => {
  // Make the same small fixture span multiple screens without changing the v4 comparison corpus.
  await page.route("**/blog/guides/alpha", async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: (await response.text()).replace(
        "</head>",
        "<style>main.center>article h2 {margin-top:110vh!important} main.center>article {padding-bottom:110vh!important}</style></head>",
      ),
    })
  })
  await page.goto(alpha)
  const resume = page.locator("[data-resume]")
  const heading = page.locator("main.center > article #計算例")
  await expect(page.locator("#reader-resume")).toHaveCount(1)
  await expect(page.locator(".bookmark-btn")).toHaveAttribute("aria-pressed", "false")
  const saved = () =>
    page.evaluate(
      ({ key, alpha }) => JSON.parse(localStorage.getItem(key) ?? "{}")?.progress?.[alpha]?.heading,
      { key, alpha },
    )
  await heading.evaluate((el) => el.scrollIntoView({ behavior: "instant" }))
  await expect.poll(saved).toBe("計算例")
  await page.goto("bookmarks")
  await page.goto(alpha + "#overview")
  await expect(page.locator("main.center #overview")).toBeInViewport()
  await expect(resume).toHaveCount(0)
  await page.goto("bookmarks")
  await page.goto(alpha)
  await expect(resume).toContainText("計算例")
  await resume.click()
  await expect(heading).toBeInViewport()
  await expect(heading).toBeFocused()
  await page.evaluate(() =>
    window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" }),
  )
  await expect.poll(saved).toBeUndefined()
  await page.goto("bookmarks")
  await page.goto(alpha)
  await expect(resume).toHaveCount(0)
})

test("One explained published next step, not a replacement for Recent Articles", async ({
  page,
}) => {
  await page.goto("guides/lesson-01")
  const next = page.locator("[data-reader-next]")
  await expect(next).toHaveCount(1)
  await expect(next.locator("a")).toHaveText("Lesson 02")
  await expect(next.locator("p")).toHaveText(/\S/)
  await expect(page.locator(".recent-notes")).toBeVisible()
  await next.locator("a").click()
  await expect(page).toHaveURL(/\/guides\/lesson-02$/)
  await page.goBack()
  await expect(page).toHaveURL(/\/guides\/lesson-01$/)
  await page.goto("tags/systems")
  await expect(next).toHaveCount(0)
})

test("Garden export and merge preview: local-only, no implicit download, unknown records kept", async ({
  page,
}) => {
  await page.goto("bookmarks")
  await page.evaluate((key) => {
    localStorage.setItem("quartz-bookmarks", JSON.stringify(["guides/alpha", "Old/Gone"]))
    localStorage.setItem(
      key,
      JSON.stringify({
        version: 1,
        progress: { "guides/alpha": { heading: "overview", fraction: 0.4, updatedAt: 42 } },
        enabled: true,
        seen: {},
      }),
    )
    localStorage.setItem("other-private-value", "DO_NOT_EXPORT")
  }, key)
  await page.reload()
  const panel = page.locator("#reader-settings")
  await panel.locator("summary").click()
  const pending = page.waitForEvent("download")
  await panel.locator("[data-reader-export]").click()
  const downloaded = await pending
  const raw = await readFile(await downloaded.path(), "utf8")
  expect(raw).not.toContain("DO_NOT_EXPORT")
  const file = JSON.parse(raw)
  expect(file.bookmarks).toEqual(["guides/alpha", "Old/Gone"])
  expect(file.reader.progress[alpha].heading).toBe("overview")
  await page.evaluate((key) => {
    localStorage.setItem("quartz-bookmarks", JSON.stringify(["notes/delta"]))
    localStorage.removeItem(key)
  }, key)
  await page.reload()
  await panel.locator("summary").click()
  const state = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem("quartz-bookmarks") ?? "[]") as string[])
  const load = () =>
    panel.locator("[data-reader-import]").setInputFiles({
      name: "garden.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw),
    })
  await load()
  await expect(panel.locator("[data-reader-preview]")).toBeVisible()
  expect(await state()).toEqual(["notes/delta"])
  await panel.locator("[data-reader-merge]").click()
  await expect.poll(state).toEqual(["notes/delta", "guides/alpha", "Old/Gone"])
  await expect(page.locator("#bookmark-list-container h3 a")).toHaveCount(2)
  await expect(
    page.locator("[data-reader-slug='guides/alpha'] [data-offline-state='unavailable']"),
  ).toHaveCount(1)
  await expect
    .poll(() =>
      page.evaluate(
        (key) => JSON.parse(localStorage.getItem(key) ?? "{}").progress?.["guides/alpha"]?.heading,
        key,
      ),
    )
    .toBe("overview")
  await panel.locator("[data-reader-enabled]").uncheck()
  await panel.locator("[data-reader-clear]").click()
  await panel.locator("[data-reader-confirm]").click()
  const cleared = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}"), key)
  expect(cleared).toMatchObject({ enabled: false, seen: {}, progress: {} })
  expect(Object.keys(cleared.progress)).toHaveLength(0)
  expect(await state()).toHaveLength(3)
})
