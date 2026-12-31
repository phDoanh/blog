import type { Page } from "playwright/test"
import { test, expect } from "./browser.mjs"

const alpha = "guides/alpha"
const beta = "guides/beta"
const historical = process.env.SITE_REF === "hist"

function plant(page: Page) {
  return page.getByRole("button", { name: "Plant", exact: true })
}

async function decide(page: Page, action: "cancel" | "add" | "remove") {
  await plant(page).click()
  const modal = page.locator(".bookmark-modal")
  await expect(modal.locator(".bookmark-modal-title")).toHaveText(
    action === "remove"
      ? "Uproot this article from your garden?"
      : "Plant this article in your garden?",
  )
  await modal.getByRole("button", { name: action === "cancel" ? "Cancel" : "Confirm" }).click()
  await expect(modal).toHaveCount(0)
}

function saved(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem("quartz-bookmarks") ?? "[]"))
}

test("Plant: cancel, save once, reload and remove across two article tabs", async ({
  page,
  context,
}) => {
  await page.goto(alpha)
  const other = await context.newPage()
  await other.goto(alpha)
  await expect(plant(page)).toHaveAttribute("data-slug", alpha)
  await expect(plant(other)).toBeVisible()

  await decide(page, "cancel")
  expect(await saved(page)).toEqual([])
  await expect(plant(page)).not.toHaveClass(/\bactive\b/)

  await decide(page, "add")
  await expect(plant(page)).toHaveClass(/\bactive\b/)
  await expect(plant(other)).toHaveClass(/\bactive\b/)
  await page.reload()
  expect(await saved(page)).toEqual([alpha])
  await expect(plant(page)).toHaveClass(/\bactive\b/)

  await decide(other, "remove")
  await expect(plant(other)).not.toHaveClass(/\bactive\b/)
  await expect(plant(page)).not.toHaveClass(/\bactive\b/)
  expect(await saved(page)).toEqual([])
})

test("Garden: live list, newest first, filtered tags and dynamic preview", async ({
  page,
  context,
}) => {
  await page.goto("bookmarks")
  const titles = page.locator("#bookmark-list-container h3 a")
  await expect(page.locator("#bookmark-count")).toHaveText(
    "There are no articles in your garden yet.",
  )
  const article = await context.newPage()
  await article.goto(beta)
  await decide(article, "add")
  await expect(titles).toHaveText(["Beta"])
  await article.goto(alpha)
  await decide(article, "add")
  expect(await saved(article)).toEqual([beta, alpha])
  await expect(titles).toHaveText(["Alpha", "Beta"])
  await expect(page.locator("#bookmark-count")).toHaveText("2 article(s) in your garden.")
  await expect(titles.first()).toHaveAttribute("href", "/blog/guides/alpha")
  const tags = page.locator("#bookmark-list-container .section-li").first().locator(".tag-link")
  await expect(tags).toContainText(["systems"])
  await expect(tags.filter({ hasText: "explorable" })).toHaveCount(0)
  await decide(article, "remove")
  await expect(titles).toHaveText(["Beta"])
  await page.bringToFront()
  await titles.hover()
  await expect(page.locator(".active-popover")).toContainText("BETA_BODY_V1")
})

test("Plant is absent on home, folder and tag indexes", async ({ page }) => {
  for (const route of ["./", "guides/", "tags/systems"]) {
    expect((await page.goto(route))?.status(), route).toBe(200)
    await expect(page.locator(".bookmark-btn")).toHaveCount(0)
  }
})

test(`Garden graph controls; See links ${historical ? "enabled (HIST)" : "absent (v4)"}`, async ({
  page,
}, info) => {
  await page.goto(alpha)
  const garden = page.locator(".graph-outer .graph-container")
  const open = page.getByRole("button", { name: "Open Garden" })
  await expect(open).toBeVisible()
  await expect(garden.filter({ has: page.locator("canvas") })).toHaveCount(2)
  const trigger = page.locator(".graph-trigger-button")
  const overlay = page.locator(".graph-container-outer")
  if (historical) {
    // Both scripts target every mount. Controls are not proof of dataset ownership.
    await expect(trigger).toHaveAccessibleName("See links")
    // HIST attaches the click handler only after its own asynchronous render loop.
    await expect(async () => {
      await trigger.click()
      await expect(overlay).toBeVisible({ timeout: 1000 })
    }).toPass({ timeout: 10000 })
    await expect(overlay.locator("canvas").first()).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(overlay).toBeHidden()
    await expect(open).toBeVisible()
  } else {
    await expect(trigger).toHaveCount(0)
    await expect(overlay).toHaveCount(0)
  }
  await info.attach("graph-mounts", {
    contentType: "application/json",
    body: JSON.stringify(
      await page.locator(".graph-container").evaluateAll((mounts) =>
        mounts.map((mount) => ({
          role: mount.closest(".graph-outer") ? "garden" : "article",
          width: mount.clientWidth,
          height: mount.clientHeight,
          canvases: mount.querySelectorAll("canvas").length,
        })),
      ),
    ),
  })
  await open.click()
  await expect(page).toHaveURL(/\/blog\/bookmarks$/)
  await expect(page.locator("#bookmark-count")).toBeVisible()
})

test("Online fallback and Garden are distinct routes", async ({ page }) => {
  expect((await page.goto("offline"))?.status()).toBe(200)
  await expect(page.locator("article h1")).toHaveText("Internet Disconnected!")
  await expect(page.locator("article a")).toHaveAttribute("href", "/blog/")
  await expect(page.locator("#bookmark-count")).toHaveCount(0)
  expect((await page.goto("bookmarks"))?.status()).toBe(200)
  await expect(page.locator("h1.article-title")).toHaveText("Your Garden")
  await expect(page.locator("#bookmark-list-container")).toHaveCount(1)
})

test.describe("Cold nested entry with real worker registration", () => {
  test.use({ serviceWorkers: "allow" })

  test("Known v4 defect: page-relative worker misses /blog/sw.js; save is local only", async ({
    page,
    request,
  }, info) => {
    // Observe the native attempt through settlement, without substituting a worker.
    await page.addInitScript(() => {
      const sw = navigator.serviceWorker
      const register = sw.register.bind(sw)
      sw.register = (url, options) => {
        const result = register(url, options)
        result.catch(() => {
          const path = new URL(String(url), location.href).pathname
          document.documentElement.dataset.failedWorker = path
        })
        return result
      }
    })
    await page.goto(alpha)
    await expect(page.locator("html")).toHaveAttribute("data-failed-worker", "/blog/guides/sw.js")
    expect((await request.get("guides/sw.js", { maxRedirects: 0 })).status()).toBe(404)
    const worker = await request.get("sw.js", { maxRedirects: 0 })
    expect(worker.status()).toBe(200)
    expect(await worker.text()).toContain("CACHE_PAGE")
    const state = await page.evaluate(async () => ({
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
      scopes: (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope),
    }))
    await info.attach("nested-entry", {
      contentType: "application/json",
      body: JSON.stringify(state),
    })
    expect(state).toEqual({ controller: null, scopes: [] })
    await decide(page, "add")
    expect(await saved(page)).toEqual([alpha])
    expect(await page.evaluate(() => caches.match(location.href).then(Boolean))).toBe(false)
  })
})
