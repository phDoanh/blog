import type { BrowserContext, Locator, Page } from "playwright/test"
import { expect, test } from "./browser.mjs"

const alpha = "guides/alpha"
const delta = "notes/delta"
const target = "/blog/" + alpha
const cacheName = "blog-garden-v5:/blog/"
const status = (state: string) => `[data-offline-state="${state}"]`
const plant = (page: Page) => page.locator(".bookmark-btn")
const retry = (root: Page | Locator) => root.getByRole("button", { name: "Retry", exact: true })
const titles = (page: Page) => page.locator("#bookmark-list-container h3 a")
const item = (page: Page) =>
  page
    .locator("#bookmark-list-container .section-li")
    .filter({ has: page.locator(`h3 a[href="${target}"]`) })

type Receipt = { success: boolean; available: boolean; id: string; url: string }
type Command = { type: string; url: string; reply?: Receipt }
declare global {
  interface Window {
    plantProbe: { changes: string[][]; commands: Command[]; release?: () => void }
  }
}

test.use({ serviceWorkers: "allow" })

// Only seed an empty profile. In particular, never put a removed save back on reload.
async function visit(
  page: Page,
  mode: "normal" | "hold" | "timeout" | "absent" = "normal",
  seed = [delta],
) {
  await page.addInitScript(
    ({ mode, seed, target }) => {
      if (window !== top) return
      const key = "quartz-bookmarks"
      if (
        seed.length &&
        !sessionStorage.getItem("plant-seeded") &&
        localStorage.getItem(key) === null
      ) {
        localStorage.setItem(key, JSON.stringify(seed))
        sessionStorage.setItem("plant-seeded", "yes")
      }
      const probe: Window["plantProbe"] = { changes: [], commands: [] }
      window.plantProbe = probe
      document.addEventListener("bookmarkchange", () => {
        probe.changes.push(JSON.parse(localStorage.getItem(key) ?? "[]"))
      })
      if (mode === "absent") {
        Reflect.deleteProperty(Navigator.prototype, "serviceWorker")
        return
      }
      // Forward the actual message and actual receipt. In the race tests delay
      // delivery to the client, not the cache commit or a second tab's requests.
      ServiceWorker.prototype.postMessage = new Proxy(ServiceWorker.prototype.postMessage, {
        apply(send, worker, args) {
          const [message, transfer] = args
          if (!["CACHE_PAGE", "REMOVE_PAGE"].includes(message?.type)) {
            return Reflect.apply(send, worker, args)
          }
          const command: Command = { type: message.type, url: message.url }
          probe.commands.push(command)
          if (mode === "timeout" && command.type === "CACHE_PAGE") return
          const port = Array.isArray(transfer) ? transfer[0] : transfer.transfer[0]
          const channel = new MessageChannel()
          channel.port1.onmessage = ({ data }) => {
            command.reply = data
            const deliver = () => {
              port.postMessage(data)
              port.close()
              channel.port1.close()
            }
            if (mode === "hold" && command.type === "CACHE_PAGE" && command.url === target)
              probe.release = deliver
            else deliver()
          }
          return Reflect.apply(send, worker, [message, [channel.port2]])
        },
      })
    },
    { mode, seed, target },
  )
  expect((await page.goto(alpha))?.status()).toBe(200)
  await expect(page.locator("article")).toContainText("ALPHA_BODY_V1")
  await expect(plant(page)).toHaveAttribute("data-slug", alpha)
  if (mode === "absent") {
    expect(await page.evaluate(() => "serviceWorker" in navigator)).toBe(false)
    return
  }
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL))
    .toBe(new URL("/blog/sw.js", page.url()).href)
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(
    new URL("/blog/", page.url()).href,
  )
}

async function decide(page: Page, action: "add" | "cancel" | "remove" = "add") {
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

function log(page: Page) {
  return page.evaluate(() => {
    const { commands, changes } = window.plantProbe
    return { commands, changes }
  })
}

async function unavailable(root: Page | Locator) {
  const label = root.locator(status("unavailable"))
  await expect(label).toBeVisible({ timeout: 12000 })
  await expect(label).toHaveText("Saved, not available offline")
  await expect(root.locator(status("available"))).toHaveCount(0)
  await expect(retry(root)).toBeVisible()
}

async function membership(page: Page) {
  await expect(plant(page)).toHaveClass(/\bactive\b/)
  await expect(plant(page)).toHaveAttribute("aria-pressed", "true")
  expect(await saved(page)).toEqual([delta, alpha])
  const graph = page.locator('[data-graph-owner="garden"] [data-node-id]')
  await expect
    .poll(() =>
      graph.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("data-node-id")).sort()),
    )
    .toEqual([alpha, delta])
}

async function direct(page: Page, type: "CACHE_PAGE" | "STATUS_PAGE", url = target) {
  const reply = await page.evaluate(
    ({ type, url }) =>
      new Promise<Receipt>((resolve) => {
        const channel = new MessageChannel()
        channel.port1.onmessage = (event) => {
          channel.port1.close()
          resolve(event.data)
        }
        navigator.serviceWorker.controller!.postMessage({ type, url, id: "independent" }, [
          channel.port2,
        ])
      }),
    { type, url },
  )
  expect(reply.id).toBe("independent")
  return reply
}

function cached(page: Page, path = target) {
  return page.evaluate(async (path) => (await caches.match(path))?.text() ?? null, path)
}

// Exercise the worker's own exception paths without replacing its message
// handler. Limit the failure to one article, never registration or the shell.
async function failCopies(context: BrowserContext, fault: "fetch" | "write", count: number) {
  const [worker] = context.serviceWorkers()
  await worker.evaluate(
    ({ target, fault, count }) => {
      const fail = (request: RequestInfo | URL) => {
        const url = request instanceof Request ? request.url : String(request)
        return new URL(url, location.href).pathname === target && count-- > 0
      }
      if (fault === "fetch") {
        const fetch = globalThis.fetch
        globalThis.fetch = async (request, init) => {
          if (fail(request)) throw new TypeError("synthetic article download failure")
          return fetch(request, init)
        }
      } else {
        const put = Cache.prototype.put
        Cache.prototype.put = async function (request, response) {
          if (fail(request)) throw new DOMException("synthetic quota", "QuotaExceededError")
          return put.call(this, request, response)
        }
      }
    },
    { target, fault, count },
  )
}

async function disconnect(context: BrowserContext) {
  // The harness routes all requests (disables HTTP cache) and serves no-store.
  // Also block network from the worker, not only renderer-originated requests.
  await context.setOffline(true)
  await context.route("**/*", (route) => route.abort("internetdisconnected"))
  for (const page of context.pages()) await page.close()
  const originSuccesses: string[] = []
  context.on("response", (response) => {
    if (response.ok() && !response.fromServiceWorker()) originSuccesses.push(response.url())
  })
  return originSuccesses
}

async function cold(context: BrowserContext, path: string) {
  const page = await context.newPage()
  const workerPaths = new Set<string>()
  page.on("response", (response) => {
    if (response.ok() && response.fromServiceWorker())
      workerPaths.add(new URL(response.url()).pathname)
  })
  const response = await page.goto(path)
  expect(response?.fromServiceWorker()).toBe(true)
  expect(response?.status()).toBe(200)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  for (const resource of [
    /^\/blog\/static\/contentIndex\.json$/,
    /^\/blog\/index(-\w+)?\.css$/,
    /^\/blog\/prescript(-\w+)?\.js$/,
    /^\/blog\/postscript(-\w+)?\.js$/,
  ]) {
    await expect.poll(() => [...workerPaths]).toContainEqual(expect.stringMatching(resource))
  }
  if (path === alpha) {
    await expect(page.locator("article")).toContainText("ALPHA_BODY_V1")
    await expect(plant(page)).toHaveClass(/\bactive\b/)
    await expect(page.locator(status("available"))).toBeVisible()
  }
  return page
}

for (const removing of [false, true]) {
  test(`early Plant activation before first nav: ${removing ? "remove" : "add"}`, async ({
    page,
    isMobile,
  }) => {
    const seed = removing ? [delta, alpha] : [delta]
    await page.addInitScript((keys) => {
      localStorage.setItem("quartz-bookmarks", JSON.stringify(keys))
    }, seed)
    const held = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    await page.route(
      /\/postscript(-\w+)?\.js$/,
      async (route) => {
        held.resolve()
        await release.promise
        await route.continue()
      },
      { times: 1 },
    )
    const button = plant(page)
    const modal = page.locator(".bookmark-modal")
    let ready
    try {
      await page.goto(alpha, { waitUntil: "commit" })
      await held.promise
      await expect(button).toHaveAttribute("data-slug", alpha)
      await expect(button).toBeVisible()
      await expect(button).toBeEnabled()
      ready = await button.evaluateHandle((el) => {
        const probe = {
          hits: 0,
          nav: new Promise<void>((resolve) =>
            document.addEventListener("nav", () => resolve(), { once: true }),
          ),
        }
        el.addEventListener(
          "click",
          (event) => {
            if (event.isTrusted) probe.hits++
          },
          true,
        )
        return probe
      })
      // Repeat while pending, but never activate a confirmation that opened immediately.
      for (let i = 0; i < 2; i++) {
        if (await modal.isVisible()) break
        if (isMobile) await button.tap()
        else await button.press("Enter")
      }
      expect(await ready.evaluate(({ hits }) => hits)).toBeGreaterThan(0)
      expect(await saved(page)).toEqual(seed)
    } finally {
      release.resolve()
    }
    await ready.evaluate(({ nav }) => nav)
    for (const normal of [false, true]) {
      if (normal) await button.click()
      await expect(modal).toHaveCount(1)
      await expect(modal.locator(".bookmark-modal-title")).toHaveText(
        removing ? "Uproot this article from your garden?" : "Plant this article in your garden?",
      )
      expect(await saved(page)).toEqual(seed)
      await modal.getByRole("button", { name: "Cancel" }).click()
      await expect(modal).toHaveCount(0)
      expect(await saved(page)).toEqual(seed)
    }
  })
}

test("PL-01: cancelling does not write, signal membership or ask the worker to save", async ({
  page,
}) => {
  await visit(page)
  await decide(page, "cancel")
  await expect(plant(page)).not.toHaveClass(/\bactive\b/)
  expect(await saved(page)).toEqual([delta])
  expect(await log(page)).toEqual({ commands: [], changes: [] })
  expect(await cached(page)).toBeNull()
})

test("PL-02: failed local write reports failure and leaves Delta alone", async ({ page }) => {
  await visit(page)
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key === "quartz-bookmarks")
        throw new DOMException("synthetic quota", "QuotaExceededError")
      original.call(this, key, value)
    }
  })
  await decide(page)
  await expect(page.getByRole("alert")).toBeVisible()
  await expect(plant(page)).not.toHaveClass(/\bactive\b/)
  await expect(page.locator(status("available"))).toHaveCount(0)
  expect(await saved(page)).toEqual([delta])
  expect(await log(page)).toEqual({ commands: [], changes: [] })
  expect(await cached(page)).toBeNull()
})

test("PL-03: one durable save precedes the slow download and delayed acknowledgment", async ({
  page,
  context,
}) => {
  await visit(page, "hold")
  const [worker] = context.serviceWorkers()
  const download = await worker.evaluateHandle((target) => {
    const fetch = globalThis.fetch
    const gate = { started: false, resume: () => {} }
    globalThis.fetch = async (request, init) => {
      const url = request instanceof Request ? request.url : String(request)
      if (new URL(url, location.href).pathname === target) {
        globalThis.fetch = fetch
        gate.started = true
        await new Promise<void>((resolve) => {
          gate.resume = resolve
        })
      }
      return fetch(request, init)
    }
    return gate
  }, target)
  await decide(page)
  await expect.poll(() => download.evaluate((gate) => gate.started)).toBe(true)
  expect(await cached(page)).toBeNull()
  expect(await saved(page)).toEqual([delta, alpha])
  await expect(page.locator(status("pending"))).toBeVisible()
  await expect(page.locator(status("available"))).toHaveCount(0)
  await download.evaluate((gate) => gate.resume())
  await download.dispose()
  await expect.poll(async () => (await log(page)).commands[0]?.reply?.available).toBe(true)
  await expect(page.locator(status("pending"))).toBeVisible()
  await expect(page.locator(status("available"))).toHaveCount(0)
  await membership(page)
  expect((await log(page)).changes).toEqual([[delta, alpha]])
  await page.evaluate(() => window.plantProbe.release!())
  await expect(page.locator(status("available"))).toBeVisible()
  expect((await log(page)).changes).toEqual([[delta, alpha]])
  expect((await log(page)).commands).toHaveLength(1)
})

for (const fault of ["absent", "timeout", "fetch", "write"] as const) {
  test(`PL-04: ${fault} keeps membership across tabs and reload, never reports a copy`, async ({
    page,
    context,
  }) => {
    await visit(page, fault === "absent" || fault === "timeout" ? fault : "normal")
    const other = await context.newPage()
    await other.goto(alpha)
    await expect(plant(other)).toBeVisible()
    if (fault === "fetch" || fault === "write") await failCopies(context, fault, 1)
    await decide(page)
    await unavailable(page)
    await membership(page)
    await membership(other)
    await unavailable(other)
    expect((await log(page)).changes).toEqual([[delta, alpha]])
    expect((await log(page)).commands).toHaveLength(fault === "absent" ? 0 : 1)
    expect(await cached(page)).toBeNull()
    await page.reload()
    await membership(page)
    await unavailable(page)
    await other.goto("bookmarks")
    await expect(titles(other)).toHaveText(["Alpha", "Delta"])
    await unavailable(item(other))
  })
}

test("PL-05: two failed retries then a cold offline read without a second membership event", async ({
  page,
  context,
}) => {
  await visit(page)
  const garden = await context.newPage()
  await garden.goto("bookmarks")
  await expect(titles(garden)).toHaveText(["Delta"])
  await failCopies(context, "fetch", 3)
  await decide(page)
  for (let attempt = 1; attempt <= 3; attempt++) {
    await expect
      .poll(async () => (await log(page)).commands[attempt - 1]?.reply?.success)
      .toBe(false)
    await unavailable(page)
    await membership(page)
    await expect(titles(garden)).toHaveText(["Alpha", "Delta"])
    await unavailable(item(garden))
    await retry(page).click()
  }
  await expect(page.locator(status("available"))).toBeVisible()
  await membership(page)
  await expect(titles(garden)).toHaveText(["Alpha", "Delta"])
  const { changes, commands } = await log(page)
  expect(changes).toEqual([[delta, alpha]])
  expect(commands.map((command) => command.reply?.available)).toEqual([false, false, false, true])
  const origin = await disconnect(context)
  await cold(context, alpha)
  expect(origin).toEqual([])
})

test("PL-06: remove during retry wins over an older success and keeps Delta readable", async ({
  page,
  context,
}) => {
  await visit(page, "hold", [delta, alpha])
  await unavailable(page)
  expect((await direct(page, "CACHE_PAGE", "/blog/" + delta)).available).toBe(true)
  const other = await context.newPage()
  await other.goto(alpha)
  await membership(other)
  await retry(page).click()
  await expect
    .poll(
      async () =>
        (await log(page)).commands.find((command) => command.url === target)?.reply?.available,
    )
    .toBe(true)
  await expect(page.locator(status("pending"))).toBeVisible()
  expect(await cached(page)).toContain("ALPHA_BODY_V1")
  await decide(page, "remove")
  await expect.poll(() => cached(page)).toBeNull()
  await page.evaluate(() => window.plantProbe.release!())
  expect((await direct(page, "STATUS_PAGE")).available).toBe(false)
  for (const tab of [page, other]) {
    await expect(plant(tab)).not.toHaveClass(/\bactive\b/)
    await expect(tab.locator(status("available"))).toHaveCount(0)
    await expect(retry(tab)).toHaveCount(0)
    expect(await saved(tab)).toEqual([delta])
  }
  expect((await log(page)).changes).toEqual([[delta]])
  expect(await cached(page)).toBeNull()
  expect(await cached(page, "/blog/" + delta)).toContain("DELTA_BODY_V1")
})

test("PL-07: failed refresh preserves a readable copy; eviction offers retry", async ({
  page,
  context,
}) => {
  await visit(page)
  await decide(page)
  await expect(page.locator(status("available"))).toBeVisible()
  await failCopies(context, "fetch", 1)
  expect(await direct(page, "CACHE_PAGE")).toMatchObject({ success: false, available: true })
  expect(await cached(page)).toContain("ALPHA_BODY_V1")
  expect(
    await page.evaluate(
      async ({ cacheName, target }) => (await caches.open(cacheName)).delete(target),
      { cacheName, target },
    ),
  ).toBe(true)
  await page.reload()
  await unavailable(page)
  await membership(page)
  expect((await log(page)).changes).toEqual([])
})

test("Garden identifies an updated tutorial and reports failed refresh without erasing a usable copy", async ({
  page,
  context,
}) => {
  await visit(page)
  await decide(page)
  await expect(page.locator(status("available"))).toBeVisible()
  const key = "quartz-reader-v1"
  const seen = () =>
    page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? "{}").seen?.["guides/alpha"],
      key,
    )
  await expect.poll(seen).toMatch(/^[0-9a-f]{16,64}$/)
  const original = await seen()
  await page.goto("bookmarks")
  await page.evaluate((key) => {
    const old = JSON.parse(localStorage.getItem(key)!)
    old.seen["guides/alpha"] = "0".repeat(32)
    localStorage.setItem(key, JSON.stringify(old))
  }, key)
  await page.reload()
  const row = item(page)
  await expect(row.locator("[data-reader-updated]")).toBeVisible()
  const refresh = row.locator("[data-reader-refresh]")
  await expect(refresh).toBeVisible()
  await failCopies(context, "fetch", 1)
  await refresh.click()
  await expect(row.locator("[data-reader-refresh-status]")).toHaveText(/failed|could not|unable/i)
  await expect(row.locator(status("available"))).toBeVisible()
  expect(await cached(page)).toContain("ALPHA_BODY_V1")
  await refresh.click()
  await expect(row.locator("[data-reader-refresh-status]")).toHaveText(
    /refreshed|up to date|updated/i,
  )
  await row.locator("h3 a").click()
  await expect.poll(seen).toBe(original)
  await page.goto("bookmarks")
  await expect(item(page)).toBeVisible()
  await expect(item(page).locator("[data-reader-updated]")).toHaveCount(0)
  expect(await saved(page)).toEqual([delta, alpha])
})

test("PL-08: v4 mixed-case and unknown identities survive repeated reads without false downloads", async ({
  page,
}) => {
  // The actual old/new controller handoff requires both builds; this is only the v5 mapping gate.
  const legacy = "Case/Legacy-Note"
  const original = [delta, alpha, legacy, "Unknown/Still-Saved"]
  await page.addInitScript(
    ({ legacy, target }) => {
      if (location.pathname === target)
        localStorage.setItem("graph-visited", JSON.stringify([legacy]))
    },
    { legacy, target },
  )
  await visit(page, "normal", original)
  await unavailable(page)
  await page.goto("case/legacy-note")
  await expect(plant(page)).toHaveClass(/\bactive\b/)
  await unavailable(page)
  await page.goto("bookmarks")
  for (let pass = 0; pass < 2; pass++) {
    if (pass) await page.reload()
    await expect(titles(page)).toHaveText(["Alpha", "Delta", "Legacy Note"])
    await expect(titles(page).last()).toHaveAttribute("href", "/blog/case/legacy-note")
    await expect(page.locator(status("unavailable"))).toHaveCount(3)
    // Long saved-note status text may wrap, but the short action label must not.
    const lines = await retry(item(page)).evaluate((button) => {
      const text = document.createRange()
      text.selectNodeContents(button)
      return new Set(Array.from(text.getClientRects(), (rect) => rect.top)).size
    })
    expect(lines).toBe(1)
    expect(await saved(page)).toEqual(original)
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem("graph-visited") ?? "[]")),
    ).toContain(legacy)
    expect(await log(page)).toEqual({ changes: [], commands: [] })
  }
})

test.describe("Garden entry without client scripts", () => {
  test.use({ javaScriptEnabled: false })
  test("GO-01: home, article and offline fallback link directly to Garden", async ({ page }) => {
    for (const path of ["./", alpha, "offline"]) {
      expect((await page.goto(path))?.status()).toBe(200)
      const entry = page.getByRole("link", { name: "Open Garden", exact: true })
      await expect(entry).toHaveCount(1)
      await expect(entry).toHaveAttribute("href", "/blog/bookmarks")
      await entry.click()
      await expect(page).toHaveURL(/\/blog\/bookmarks$/)
      await expect(page.locator("h1.article-title")).toHaveText("Your Garden")
    }
  })
})

test("GO-01: live Garden ordering, tags, preview, removal and route exclusions", async ({
  page,
  context,
  isMobile,
}) => {
  await visit(page)
  const garden = await context.newPage()
  await garden.goto("bookmarks")
  await expect(titles(garden)).toHaveText(["Delta"])
  await decide(page)
  await expect(page.locator(status("available"))).toBeVisible()
  await expect(titles(garden)).toHaveText(["Alpha", "Delta"])
  await garden.reload()
  await expect(garden.locator("h1.article-title")).toHaveText("Your Garden")
  await expect(garden.locator("#bookmark-count")).toHaveText("2 article(s) in your garden.")
  await expect(titles(garden)).toHaveText(["Alpha", "Delta"])
  await expect(item(garden).locator(".tag-link")).toContainText(["systems"])
  await expect(item(garden).locator(".tag-link").filter({ hasText: "explorable" })).toHaveCount(0)
  if (!isMobile) {
    await garden.bringToFront()
    await titles(garden).first().hover()
    await expect(garden.locator(".active-popover")).toContainText("ALPHA_BODY_V1")
  }
  await decide(page, "remove")
  await expect(titles(garden)).toHaveText(["Delta"])
  expect((await log(page)).changes).toEqual([[delta, alpha], [delta]])
  for (const path of ["./", "guides/", "tags/systems"]) {
    expect((await page.goto(path))?.status()).toBe(200)
    await expect(plant(page)).toHaveCount(0)
  }
})

test("GO-02: direct entry, UI save, offline cold Garden and article, then SPA read", async ({
  page,
  context,
}, info) => {
  await visit(page, "normal", [])
  await decide(page)
  await expect(page.locator(status("available"))).toBeVisible()
  const trace = await log(page)
  expect(trace.changes).toEqual([[alpha]])
  expect(trace.commands).toEqual([
    {
      type: "CACHE_PAGE",
      url: target,
      reply: expect.objectContaining({ success: true, available: true, url: target }),
    },
  ])
  expect(await cached(page)).toContain("ALPHA_BODY_V1")
  const inventory = await page.evaluate(async (cacheName) => {
    const cache = await caches.open(cacheName)
    return {
      scope: (await navigator.serviceWorker.ready).scope,
      controller: navigator.serviceWorker.controller?.scriptURL,
      keys: (await cache.keys()).map((key) => new URL(key.url).pathname),
    }
  }, cacheName)
  expect(inventory.keys).toEqual(
    expect.arrayContaining([
      target,
      "/blog/bookmarks",
      "/blog/offline",
      "/blog/static/contentIndex.json",
    ]),
  )
  await info.attach("ui-save", {
    contentType: "application/json",
    body: JSON.stringify({ trace, inventory }),
  })
  const origin = await disconnect(context)
  const garden = await cold(context, "bookmarks")
  await expect(titles(garden)).toHaveText(["Alpha"])
  await expect(item(garden).locator(status("available"))).toBeVisible()
  const article = await cold(context, alpha)
  expect(await saved(article)).toEqual([alpha])
  const documentId = await garden.evaluate(() => performance.timeOrigin)
  await titles(garden).click()
  await expect(garden).toHaveURL(/\/blog\/guides\/alpha$/)
  await expect(garden.locator("article")).toContainText("ALPHA_BODY_V1")
  expect(await garden.evaluate(() => performance.timeOrigin)).toBe(documentId)
  expect(origin).toEqual([])
})

test("GO-02/03: native prefixed control independent of Plant; online 404 vs offline fallback", async ({
  page,
  context,
}) => {
  await page.goto(alpha)
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state))
    .toBe("activated")
  expect(await direct(page, "CACHE_PAGE")).toMatchObject({
    success: true,
    available: true,
    url: target,
  })
  expect(await cached(page)).toContain("ALPHA_BODY_V1")
  expect(await saved(page)).toEqual([])
  const missing = "/blog/unknown-document"
  expect((await page.goto(missing))?.status()).toBe(404)
  await expect(page.getByText("Internet Disconnected!", { exact: true })).toHaveCount(0)
  const origin = await disconnect(context)
  const offline = await context.newPage()
  expect((await offline.goto(missing))?.fromServiceWorker()).toBe(true)
  await expect(offline.locator("article h1")).toHaveText("Internet Disconnected!")
  await expect(offline.locator('article a[href="/blog/"]')).toBeVisible()
  await expect(offline.locator("#bookmark-list-container")).toHaveCount(0)
  expect(origin).toEqual([])
})

test("GO-03 / NC-04: reject fallback HTML, missing script and invalid index despite a saved slug", async ({
  page,
}) => {
  await visit(page)
  await decide(page)
  await expect(page.locator(status("available"))).toBeVisible()
  expect((await direct(page, "STATUS_PAGE")).available).toBe(true)
  await page.evaluate(
    async ({ cacheName, target }) => {
      const cache = await caches.open(cacheName)
      await cache.put(target, (await cache.match("/blog/offline"))!)
    },
    { cacheName, target },
  )
  expect((await direct(page, "STATUS_PAGE")).available).toBe(false)
  expect((await direct(page, "CACHE_PAGE")).available).toBe(true)
  const script = await page.evaluate(async (cacheName) => {
    const cache = await caches.open(cacheName)
    const script = (await cache.keys()).find((request) =>
      /\/postscript(-\w+)?\.js$/.test(request.url),
    )!
    const backup = await cache.match(script)
    await cache.delete(script)
    return { url: script.url, body: await backup!.text() }
  }, cacheName)
  expect((await direct(page, "STATUS_PAGE")).available).toBe(false)
  await page.evaluate(
    async ({ cacheName, script }) => {
      const cache = await caches.open(cacheName)
      await cache.put(
        script.url,
        new Response(script.body, { headers: { "Content-Type": "text/javascript" } }),
      )
    },
    { cacheName, script },
  )
  expect((await direct(page, "STATUS_PAGE")).available).toBe(true)
  await page.evaluate(async (cacheName) => {
    const cache = await caches.open(cacheName)
    await cache.put("/blog/static/contentIndex.json", new Response("{"))
  }, cacheName)
  expect((await direct(page, "STATUS_PAGE")).available).toBe(false)
  expect(await saved(page)).toEqual([delta, alpha])
})

test("GO-03: keys 99, 100 and 101 evict the oldest article, not the shell", async ({
  page,
}, info) => {
  await visit(page)
  const before = await page.evaluate(async (cacheName) => {
    const cache = await caches.open(cacheName)
    const shell = (await cache.keys()).map((request) => new URL(request.url).pathname)
    for (let n = 0; n < 99 - shell.length; n++) {
      await cache.put("/blog/synthetic/" + n, new Response("pressure"))
    }
    return { shell, count: (await cache.keys()).length }
  }, cacheName)
  expect(before.count).toBe(99)
  expect(before.shell).toEqual(
    expect.arrayContaining([
      "/blog/",
      "/blog/bookmarks",
      "/blog/offline",
      "/blog/static/contentIndex.json",
    ]),
  )
  const inventory = () =>
    page.evaluate(
      async (cacheName) =>
        (await (await caches.open(cacheName)).keys()).map((key) => new URL(key.url).pathname),
      cacheName,
    )
  expect((await direct(page, "CACHE_PAGE", "/blog/" + delta)).available).toBe(true)
  const full = await inventory()
  expect(full).toHaveLength(100)
  expect(full).toContain("/blog/synthetic/0")
  expect((await direct(page, "CACHE_PAGE")).available).toBe(true)
  const trimmed = await inventory()
  expect(trimmed).toHaveLength(100)
  expect(trimmed).not.toContain("/blog/synthetic/0")
  expect(trimmed).toEqual(expect.arrayContaining([...before.shell, "/blog/" + delta, target]))
  await info.attach("cache-pressure", {
    contentType: "application/json",
    body: JSON.stringify({ before, full, trimmed }),
  })
})
