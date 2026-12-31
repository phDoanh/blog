import { appendFile } from "node:fs/promises"
import type { Locator, Page } from "playwright/test"
import { expect, test } from "./browser.mjs"

// Independent expectations from tests/site/fixtures, never from the output index.
const A = "guides/alpha"
const B = "guides/beta"
const C = "notes/gamma"
const D = "notes/delta"
const systems = "tags/systems"
const beginner = "tags/beginner"
const genai = "tags/genai"
const cycle = [
  [A, B],
  [B, C],
  [C, A],
]
const alpha = {
  nodes: [A, B, C, systems, beginner, genai],
  edges: [...cycle, [A, systems], [A, beginner], [A, genai], [B, systems]],
}
const beta = { nodes: [A, B, C, systems], edges: [...cycle, [A, systems], [B, systems]] }
const gamma = { nodes: [A, B, C], edges: cycle }
const delta = { nodes: [D], edges: [] }
const empty = { nodes: [], edges: [] }

const garden = (page: Page) => page.locator('[data-graph-owner="garden"]:visible')
const article = (page: Page) => page.locator('[data-graph-owner="article"]')
const overlay = (page: Page) => article(page).locator("dialog.graph-container-outer")
const trigger = (page: Page) => page.locator("header .graph-trigger-button")
const close = (page: Page) => overlay(page).getByRole("button", { name: "Close Graph" })
const node = (owner: Locator, id: string) => owner.locator(`a[data-node-id="${id}"]`)
// Quartz wraps a tag's article and its separate page listing together.
const body = (page: Page) =>
  page.locator('.center > article, .center > [data-quartz-plugin="tag-page"] > article')

async function activate(target: Locator) {
  if (test.info().project.use.hasTouch) await target.tap()
  else await target.click()
}

async function togglePlant(page: Page, adding: boolean) {
  const button = page.locator(".bookmark-btn")
  await activate(button)
  const modal = page.locator(".bookmark-modal")
  await expect(modal).toContainText(adding ? "Plant this article" : "Uproot this article")
  await activate(modal.getByRole("button", { name: "Confirm", exact: true }))
  await expect(modal).toBeHidden()
  if (adding) await expect(button).toHaveClass(/\bactive\b/)
  else await expect(button).not.toHaveClass(/\bactive\b/)
}

async function plantDelta(page: Page) {
  await page.goto(D)
  await togglePlant(page, true)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("quartz-bookmarks")!))).toEqual([
    D,
  ])
  await page.goto(A)
  await expect(overlay(page)).toBeHidden()
  await graphs(page, delta)
}

async function openGraph(page: Page) {
  await expect(trigger(page)).toHaveAccessibleName("See links")
  await activate(trigger(page))
  await expect(overlay(page)).toBeVisible()
  await expect(close(page)).toBeFocused()
}

async function dismiss(page: Page, method: "button" | "Escape") {
  if (method === "button") await activate(close(page))
  else await page.keyboard.press("Escape")
  await expect(overlay(page)).toBeHidden()
  await expect(trigger(page)).toBeFocused()
  await expect(article(page).locator(".graph-viewport, canvas")).toHaveCount(0)
}

type Graph = typeof alpha

function expected({ nodes, edges }: Graph) {
  return {
    viewports: Number(nodes.length > 0),
    nodes: [...nodes].sort(),
    edges: edges.map(([source, target]) => `${source}>${target}`).sort(),
    badLinks: [],
  }
}

// Compare directed edges and real destinations, including duplicates. The
// responsive, hidden Garden and a closed dialog must not retain renderers.
async function graphs(page: Page, saved: Graph, links: Graph = empty) {
  await expect(garden(page)).toHaveCount(1)
  await expect(article(page)).toHaveCount(1)
  const read = () =>
    page.evaluate(() => {
      function snapshot(owner: string) {
        const selector = `[data-graph-owner="${owner}"]`
        const nodes = [
          ...document.querySelectorAll<HTMLAnchorElement>(`${selector} a[data-node-id]`),
        ]
        const edges = document.querySelectorAll(`${selector} svg line[data-edge-source]`)
        return {
          viewports: document.querySelectorAll(`${selector} .graph-viewport`).length,
          nodes: nodes.map((n) => n.dataset.nodeId).sort(),
          edges: [...edges]
            .map(
              (e) => e.getAttribute("data-edge-source") + ">" + e.getAttribute("data-edge-target"),
            )
            .sort(),
          badLinks: nodes
            .filter(
              (n) =>
                !n.getClientRects().length ||
                n.href !== location.origin + "/blog/" + n.dataset.nodeId,
            )
            .map((n) => n.href),
        }
      }
      return {
        garden: snapshot("garden"),
        article: snapshot("article"),
        canvases: document.querySelectorAll("[data-graph-owner] canvas").length,
      }
    })
  await expect
    .poll(read)
    .toEqual({ garden: expected(saved), article: expected(links), canvases: 0 })
  const state = { url: page.url(), viewport: page.viewportSize(), ...(await read()) }
  await appendFile(test.info().outputPath("graphs.jsonl"), JSON.stringify(state) + "\n")
}

async function arrived(page: Page, slug: string, marker: string, start: number) {
  await expect(page).toHaveURL(slug)
  await expect(body(page)).toContainText(marker)
  expect(await page.evaluate(() => performance.timeOrigin), "same SPA document").toBe(start)
  await expect(overlay(page)).toBeHidden()
}

test("GR-01 isolated Garden, directed one-hop links and real node destinations", async ({
  page,
}) => {
  test.setTimeout(90_000)
  await plantDelta(page)
  const start = await page.evaluate(() => performance.timeOrigin)
  await openGraph(page)
  await graphs(page, delta, alpha)
  await activate(node(article(page), B))
  await arrived(page, B, "BETA_BODY_V1", start)
  await graphs(page, delta)
  await openGraph(page)
  await graphs(page, delta, beta)
  await activate(node(article(page), C))
  await arrived(page, C, "GAMMA_BODY_V1", start)
  await openGraph(page)
  await graphs(page, delta, gamma)
  await node(article(page), A).press("Enter")
  await arrived(page, A, "ALPHA_BODY_V1", start)
  await openGraph(page)
  await graphs(page, delta, alpha)
  await activate(node(article(page), systems))
  await arrived(page, systems, "Notes about systems", start)
  await page.goBack()
  await arrived(page, A, "ALPHA_BODY_V1", start)
  await graphs(page, delta)
  await activate(node(garden(page), D))
  await arrived(page, D, "DELTA_BODY_V1", start)
  await openGraph(page)
  await graphs(page, delta, delta)
})

test("GR-01 Plant, Uproot and cross-tab changes affect only Garden", async ({ page, context }) => {
  await page.goto(A)
  await graphs(page, empty)
  await togglePlant(page, true)
  await graphs(page, { nodes: [A], edges: [] })
  await openGraph(page)
  await graphs(page, { nodes: [A], edges: [] }, alpha)
  const other = await context.newPage()
  await other.goto(B)
  await togglePlant(other, true)
  await graphs(page, { nodes: [A, B], edges: [[A, B]] }, alpha)
  await togglePlant(other, false)
  await graphs(page, { nodes: [A], edges: [] }, alpha)
  await other.close()
  await dismiss(page, "Escape")
  await togglePlant(page, false)
  await graphs(page, empty)
})

async function center(locator: Locator) {
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.boundingBox()
  if (!box) throw new Error("Missing graph interaction target")
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

// Use real Chromium touch input rather than dispatching synthetic pointer events.
async function gesture(page: Page, target: Locator, pinch: boolean) {
  const { x, y } = await center(target)
  if (test.info().project.use.hasTouch) {
    const client = await page.context().newCDPSession(page)
    for (const dx of [0, 10, 20, 32, 42]) {
      await client.send("Input.dispatchTouchEvent", {
        type: dx === 0 ? "touchStart" : "touchMove",
        touchPoints: pinch
          ? [
              { x: x - 32 - dx, y, id: 1 },
              { x: x + 32 + dx, y, id: 2 },
            ]
          : [{ x: x + dx, y, id: 1 }],
      })
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
    await client.detach()
  } else {
    await page.mouse.move(x, y)
    if (pinch) await page.mouse.wheel(0, -140)
    else {
      await page.mouse.down()
      await page.mouse.move(x + 42, y, { steps: 6 })
      await page.mouse.up()
    }
  }
}

async function manipulate(page: Page, owner: Locator, id: string) {
  const link = node(owner, id)
  const viewport = owner.locator(".graph-viewport")
  const position = () =>
    link.evaluate(
      (el) =>
        el.getBoundingClientRect().left -
        el.closest(".graph-viewport")!.getBoundingClientRect().left,
    )
  const scale = () =>
    viewport.evaluate((el) => {
      const transform = getComputedStyle(el).transform
      return transform === "none" ? 1 : new DOMMatrix(transform).a
    })
  const before = await position()
  await gesture(page, link, false)
  await expect.poll(position).toBeGreaterThan(before + 5)
  await expect(page).toHaveURL(A)
  const initial = await scale()
  await gesture(page, viewport, true)
  await expect.poll(scale).toBeGreaterThan(initial)
}

test("GR-02 hover, drag, zoom, keyboard, focus return and responsive teardown", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90_000)
  await plantDelta(page)
  await manipulate(page, garden(page), D)
  await openGraph(page)
  await graphs(page, delta, alpha)
  if (!isMobile) {
    const tag = node(article(page), beginner)
    await tag.hover()
    await expect(tag).toHaveClass(/\bactive\b/)
    await expect(article(page).locator("line.active")).toHaveAttribute("data-edge-target", beginner)
    await expect(node(article(page), C)).toHaveClass(/\bdimmed\b/)
  }
  await manipulate(page, article(page), A)
  await dismiss(page, "button")
  await graphs(page, delta)
  await activate(page.locator(".darkmode:visible"))
  await expect(page.locator("html")).toHaveAttribute("saved-theme", "dark")
  await trigger(page).press("Enter")
  await expect(close(page)).toBeFocused()
  await graphs(page, delta, alpha)
  const initial = page.viewportSize()!
  await page.setViewportSize(isMobile ? { width: 1280, height: 800 } : { width: 390, height: 844 })
  await expect(node(article(page), A)).toBeInViewport()
  await graphs(page, delta, alpha)
  await dismiss(page, "Escape")
  await graphs(page, delta)
  await page.setViewportSize(initial)
  await graphs(page, delta)
})

test("GR-02 delayed index across theme and rapid SPA changes draws only the last graph", async ({
  page,
}) => {
  await page.goto(D)
  await togglePlant(page, true)
  const index = Promise.withResolvers<void>()
  const pending = Promise.withResolvers<void>()
  await page.route("**/blog/static/contentIndex.json", async (route) => {
    pending.resolve()
    await index.promise
    await route.fallback()
  })
  try {
    await page.goto(A, { waitUntil: "domcontentloaded" })
    await pending.promise
    const start = await page.evaluate(() => performance.timeOrigin)
    await openGraph(page)
    await dismiss(page, "Escape")
    await activate(page.locator(".darkmode:visible"))
    await expect(page.locator("html")).toHaveAttribute("saved-theme", "dark")
    await activate(body(page).getByRole("link", { name: "Beta", exact: true }))
    await arrived(page, B, "BETA_BODY_V1", start)
    await openGraph(page)
    await dismiss(page, "button")
    await activate(body(page).getByRole("link", { name: "Gamma", exact: true }))
    await arrived(page, C, "GAMMA_BODY_V1", start)
    await openGraph(page)
    await expect(page.locator("[data-graph-owner] a[data-node-id]")).toHaveCount(0)

    // Polling the final frame alone would miss A or B drawing into C's reused
    // mount, then being replaced by C in the very same turn. Observe additions
    // themselves, including removed subtrees in the same mutation batch.
    const draws = await page.evaluateHandle(() => {
      const seen: Record<string, string[]> = { article: [], garden: [] }
      const observers = [...document.querySelectorAll<HTMLElement>("[data-graph-owner]")].map(
        (root) => {
          const ids = seen[root.dataset.graphOwner!]
          const observer = new MutationObserver((changes) => {
            for (const change of changes) {
              for (const child of change.addedNodes) {
                if (!(child instanceof Element)) continue
                if (child.matches("a[data-node-id]")) ids.push(child.getAttribute("data-node-id")!)
                for (const n of child.querySelectorAll("a[data-node-id]")) {
                  ids.push(n.getAttribute("data-node-id")!)
                }
              }
            }
          })
          observer.observe(root, { childList: true, subtree: true })
          return observer
        },
      )
      return () => {
        for (const observer of observers) observer.disconnect()
        return {
          article: [...new Set(seen.article)].sort(),
          garden: [...new Set(seen.garden)].sort(),
        }
      }
    })
    index.resolve()
    await graphs(page, delta, gamma)
    const actual = await draws.evaluate((finish) => finish())
    await draws.dispose()
    expect(actual).toEqual({ article: [A, B, C], garden: [D] })
  } finally {
    index.resolve()
  }
  await dismiss(page, "Escape")
  await graphs(page, delta)
  await page.goBack()
  await expect(body(page)).toContainText("BETA_BODY_V1")
  await openGraph(page)
  await graphs(page, delta, beta)
})

test("GR-02 Open Garden works without WebGL or WebGPU", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "gpu", { value: undefined })
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", { value: () => null })
  })
  await plantDelta(page)
  await activate(garden(page).getByRole("link", { name: "Open Garden" }))
  await expect(page).toHaveURL("bookmarks")
  await expect(page.locator("#bookmark-list-container h3 a")).toHaveText("Delta")
})

test.describe("No renderer", () => {
  test.use({ javaScriptEnabled: false })
  test("GR-02 Open Garden is a usable server-rendered link", async ({ page }) => {
    await page.goto(A)
    await expect(page.locator(".graph-viewport")).toHaveCount(0)
    await activate(garden(page).getByRole("link", { name: "Open Garden" }))
    await expect(page).toHaveURL("bookmarks")
    await expect(page.locator("h1.article-title")).toHaveText("Your Garden")
    await expect(page.locator("#bookmark-list-container")).toBeAttached()
  })
})
