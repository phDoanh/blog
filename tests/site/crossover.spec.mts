import { spawn, type ChildProcess } from "node:child_process"
import { once } from "node:events"
import { readFile } from "node:fs/promises"
import { isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"
import type { Page } from "playwright/test"
import { expect, test as base } from "./browser.mjs"

// Opt in with two independently built synthetic outputs. Never replace files
// under the normal Playwright webServer, including when a test fails midway.
const v4 = process.env.V4_DIR ?? ""
const v5 = process.env.SITE_DIR ?? ""
const script = fileURLToPath(new URL("./server.mjs", import.meta.url))
const test = base.extend<{ serve: (directory: string) => Promise<string> }>({
  serve: async ({}, use) => {
    for (const directory of [v4, v5]) {
      if (!isAbsolute(directory)) throw new Error("Set absolute V4_DIR and SITE_DIR fixture paths")
      const alpha = await readFile(join(directory, "guides/alpha.html"), "utf8")
      if (!alpha.includes("ALPHA_BODY_V1")) throw new Error("Expected a synthetic fixture build")
    }
    let child: ChildProcess | undefined
    let url: string | undefined
    async function stop() {
      if (!child || child.exitCode !== null || child.signalCode !== null) return
      const exited = once(child, "exit")
      child.kill()
      await exited
    }
    try {
      await use(async (directory) => {
        await stop()
        const port = url ? new URL(url).port : "0"
        const server = spawn(process.execPath, [script, directory, port], {
          stdio: ["ignore", "pipe", "inherit"],
        })
        child = server
        const ready = await Promise.race([
          once(server.stdout, "data").then(([line]) => String(line).trim()),
          once(server, "exit").then(([code]) => {
            throw new Error(`Crossover server exited before listening: ${code}`)
          }),
        ])
        expect(ready).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/blog\/$/)
        if (url) expect(ready).toBe(url)
        url = ready
        return ready
      })
    } finally {
      await stop()
    }
  },
})

test.skip(!v4, "PL-08 requires explicit V4_DIR and SITE_DIR synthetic outputs")
test.use({
  serviceWorkers: "allow",
  // The inherited browser fixture restricts requests to this exact origin.
  baseURL: async ({ serve }, use) => use(await serve(v4)),
})

const alpha = "guides/alpha"
const beta = "guides/beta"
const legacy = "Case/Legacy-Note"
const canonical = "case/legacy-note"
const unknown = "Retired/Not-In-Index"

async function open(page: Page, directory: string, slug: string, marker?: string) {
  const response = await page.goto(slug)
  expect(response?.status(), slug).toBe(200)
  // The URLs and body markers are shared. Reject stale HTML from the other build.
  const file = await readFile(join(directory, slug + ".html"))
  expect((await response!.body()).equals(file), `Current build served: ${slug}`).toBe(true)
  if (marker) await expect(page.locator(".center > article")).toContainText(marker)
}

const plant = (page: Page) => page.locator(".bookmark-btn")
const titles = (page: Page) => page.locator("#bookmark-list-container h3 a")
const active = /\bactive\b/

async function change(page: Page, action: "add" | "remove") {
  // Interact in the user's active tab, leaving the other views open to
  // receive storage events. Do not bring passive observer tabs forward.
  await page.bringToFront()
  await plant(page).click()
  const modal = page.locator(".bookmark-modal")
  await expect(modal.locator(".bookmark-modal-title")).toHaveText(
    action === "add"
      ? "Plant this article in your garden?"
      : "Uproot this article from your garden?",
  )
  await modal.getByRole("button", { name: "Confirm" }).click()
  await expect(modal).toHaveCount(0)
  if (action === "add") await expect(plant(page)).toHaveClass(active)
  else await expect(plant(page)).not.toHaveClass(active)
}

function state(page: Page) {
  return page.evaluate(async () => {
    const cache = await caches.match("/blog/guides/alpha", {
      cacheName: "quartz-bookmark-cache-v4",
    })
    return {
      saved: localStorage.getItem("quartz-bookmarks"),
      visited: JSON.parse(localStorage.getItem("graph-visited") ?? "null") as string[],
      legacyCopy: (await cache?.text())?.includes("ALPHA_BODY_V1") ?? false,
      controller: navigator.serviceWorker.controller?.scriptURL ?? null,
      scope: (await navigator.serviceWorker.getRegistration())?.scope ?? null,
    }
  })
}

test("PL-08: v4 saves survive v5 and rollback in one profile with old tabs", async ({
  page: old,
  context,
  baseURL,
  serve,
}, info) => {
  // This is one profile across three builds, with real worker activation
  // and concurrent tabs. Keep the ordinary per-assertion deadlines.
  test.setTimeout(120_000)
  info.annotations.push({
    type: "limitation",
    description:
      "V4 Workbox CDN blocked: seeded cache, not proof of V4 worker installation or takeover.",
  })
  await open(old, v4, alpha, "ALPHA_BODY_V1")
  // Synthetic, otherwise unreproducible prior state only. All live memberships
  // below come from the two real Plant implementations, not storage injection.
  await old.evaluate(async (missing) => {
    const visited = JSON.parse(localStorage.getItem("graph-visited") ?? "[]")
    localStorage.setItem("graph-visited", JSON.stringify([...visited, missing]))
    localStorage.setItem("quartz-bookmarks", JSON.stringify([missing]))
    await (await caches.open("quartz-bookmark-cache-v4")).add(location.href)
  }, unknown)
  await change(old, "add")
  await open(old, v4, legacy, "This heading preserves a mixed-case path and a stable fragment.")
  await change(old, "add")
  const garden = await context.newPage()
  await open(garden, v4, "bookmarks")
  await expect(titles(garden)).toHaveText(["Alpha", "Legacy Note"])

  async function checkpoint(page: Page, phase: string, keys: string[], visits: string[]) {
    const snapshot = await state(page)
    await info.attach(phase, { body: JSON.stringify(snapshot), contentType: "application/json" })
    expect(snapshot.saved).toBe(JSON.stringify(keys))
    expect(snapshot.visited).toEqual(expect.arrayContaining(visits))
    expect(new Set(snapshot.visited.map((s) => s.toLowerCase())).size).toBe(snapshot.visited.length)
    expect(snapshot.legacyCopy).toBe(true)
    return snapshot
  }
  const original = [unknown, alpha, legacy]
  const before = await checkpoint(old, "v4-original", original, [unknown, alpha, legacy])
  expect(before.controller).toBeNull()

  await serve(v5)
  const current = await context.newPage()
  await open(
    current,
    v5,
    canonical,
    "This heading preserves a mixed-case path and a stable fragment.",
  )
  await expect(plant(current)).toHaveClass(active)
  await expect(current.locator('[data-offline-state="unavailable"]')).toContainText(
    "Saved, not available offline",
  )
  for (const tab of [current, old]) {
    await expect
      .poll(() => tab.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
      .toBe(baseURL + "sw.js")
  }
  await current.reload()
  await expect(plant(current)).toHaveClass(active)
  const migrated = await checkpoint(current, "v5-reopened", original, before.visited)
  expect(migrated.scope).toBe(baseURL)
  const list = await context.newPage()
  await open(list, v5, "bookmarks")
  await expect(titles(list)).toHaveText(["Alpha", "Legacy Note"])
  await expect(titles(list).last()).toHaveJSProperty("href", baseURL + canonical)

  // A new save from a normalized path must still be legible in a running v4
  // tab and on rollback. Removing the original must not leave a second alias.
  await change(current, "remove")
  await expect(plant(old)).not.toHaveClass(active)
  await checkpoint(current, "v5-removed", [unknown, alpha], migrated.visited)
  await change(current, "add")
  await expect(plant(old)).toHaveClass(active)
  await expect(current.locator('[data-offline-state="available"]')).toBeVisible()
  await open(current, v5, beta, "BETA_BODY_V1")
  await change(current, "add")
  await expect(current.locator('[data-offline-state="available"]')).toBeVisible()
  await expect(titles(list)).toHaveText(["Alpha", "Beta", "Legacy Note"])
  const combined = [...original, beta]
  const candidate = await checkpoint(current, "v5-added", combined, migrated.visited)

  await serve(v4)
  const back = await context.newPage()
  await open(back, v4, "bookmarks")
  await expect(titles(back)).toHaveText(["Alpha", "Beta", "Legacy Note"])
  await expect(titles(back).last()).toHaveJSProperty("href", baseURL + legacy)
  await open(back, v4, legacy, "This heading preserves a mixed-case path and a stable fragment.")
  await expect(plant(back)).toHaveClass(active)
  await open(back, v4, beta, "BETA_BODY_V1")
  await expect(plant(back)).toHaveClass(active)
  await checkpoint(back, "v4-rollback", combined, candidate.visited)
  await change(back, "remove")
  await expect(plant(current)).not.toHaveClass(active)
  await expect(titles(garden)).toHaveText(["Alpha", "Legacy Note"])
  await checkpoint(current, "v4-write-seen-by-v5", original, candidate.visited)
})
