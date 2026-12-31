import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test } from "./browser.mjs"

// Use a separate REVIEW_DIR per SITE_DIR, outside both the site and Playwright's
// disposable output. Successful capture does not approve a visual difference.
const directory = process.env.REVIEW_DIR?.trim()
const probes = [799, 800, 801, 1024, 1199, 1200, 1201]

async function measure() {
  await document.fonts.ready
  await new Promise<void>((done) =>
    requestAnimationFrame(() => requestAnimationFrame(() => done())),
  )
  const root = document.documentElement
  const width = root.clientWidth
  const height = root.clientHeight
  const selectors = {
    search: ".search-button",
    theme: ".darkmode",
    explorer: ".explorer-toggle",
    plant: ".bookmark-btn",
    share: ".share-button",
    edit: ".edit-page-btn",
    links: ".graph-trigger-button",
    reader: ".readermode",
    contents: ".toc-header",
    contributors: ".contributors-container",
    tags: ".page-header .tag-link",
    dappled: "#dappled-light",
  }
  const counts: Record<string, number> = {}
  const boxes = []
  for (const [name, selector] of Object.entries(selectors)) {
    counts[name] = 0
    for (const element of document.querySelectorAll(selector)) {
      const rect = element.getBoundingClientRect()
      if (
        !rect.width ||
        !rect.height ||
        !element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      )
        continue
      counts[name]++
      // Measure the initial view, before scrolling an action into view. A control
      // can fit the viewport but overflow a smaller scrollable toolbar.
      let left = rect.left
      let right = rect.right
      for (
        let parent = element.parentElement;
        parent && parent !== root;
        parent = parent.parentElement
      ) {
        if (getComputedStyle(parent).overflowX === "visible") continue
        const start = parent.getBoundingClientRect().left + parent.clientLeft
        left = Math.max(left, start)
        right = Math.min(right, start + parent.clientWidth)
      }
      boxes.push({
        name,
        rect: [rect.x, rect.y, rect.width, rect.height].map(Math.round),
        viewportClipX: Math.round(
          rect.width - Math.max(0, Math.min(width, rect.right) - Math.max(0, rect.left)),
        ),
        viewportClipY: Math.round(
          rect.height - Math.max(0, Math.min(height, rect.bottom) - Math.max(0, rect.top)),
        ),
        containerClipX: Math.round(rect.width - Math.max(0, right - left)),
      })
    }
  }
  const header = document.querySelector(".page-header header")
  const body = getComputedStyle(document.body)
  return {
    width,
    height,
    overflowX: Math.max(0, root.scrollWidth - width),
    toolbarOverflowX: header ? Math.max(0, header.scrollWidth - header.clientWidth) : null,
    font: body.fontFamily,
    background: body.backgroundColor,
    color: body.color,
    counts,
    boxes,
  }
}

if (directory) {
  for (const theme of ["light", "dark"] as const) {
    test("capture Alpha for manual review: " + theme, async ({ page }, info) => {
      const project = info.project.name
      const name = "alpha-" + project + "-" + theme
      const primary = page.viewportSize()!
      const sizes = [primary]
      if (project === "desktop") {
        for (const width of probes) sizes.push({ width, height: primary.height })
      }
      await mkdir(directory, { recursive: true })
      await page.emulateMedia({ colorScheme: theme })
      const samples = []
      for (const size of sizes) {
        await page.setViewportSize(size)
        const response = await page.goto("guides/alpha")
        expect(response?.status()).toBe(200)
        await expect(page.locator(".center > article")).toContainText("ALPHA_BODY_V1")
        await expect(page.locator("html")).toHaveAttribute("saved-theme", theme)
        await page.locator(".explorer .folder-container").first().waitFor({ state: "attached" })
        const sample = await page.evaluate(measure)
        samples.push({ requested: size, ...sample })
        if (size === primary) {
          await page.screenshot({
            path: join(directory, name + ".jpg"),
            type: "jpeg",
            quality: 78,
            fullPage: false,
            animations: "disabled",
            scale: "css",
          })
        }
      }
      await writeFile(
        join(directory, name + ".json"),
        JSON.stringify({ project, theme, samples }, null, 2) + "\n",
      )
    })
  }
}
