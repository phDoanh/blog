import { strict as assert } from "node:assert"
import { createHash } from "node:crypto"
import { test } from "node:test"
import { gardenWorker } from "./worker"

const root = "https://example.test/shelf/"
const alpha = root + "guides/alpha"
const beta = root + "guides/beta"
const slugs = ["guides/alpha", "guides/beta"]
const assets = ["index.css", "postscript.js", "static/scripts/script-1.js"]
const page = (slug: string, script = "postscript.js") =>
  new Response(
    `<body data-slug="${slug}"><article>${slug}</article><script src="${script}"></script></body>`,
    {
      headers: { "Content-Type": "text/html" },
    },
  )

function fixture() {
  const stored = new Map<string, Response>()
  const network = new Map<string, Response>()
  for (const slug of ["", "bookmarks", "offline", ...slugs]) {
    network.set(root + slug, page(slug || "index"))
  }
  for (const file of assets) {
    network.set(
      root + file,
      new Response("/*ok*/", {
        headers: { "Content-Type": file.endsWith(".js") ? "text/javascript" : "text/css" },
      }),
    )
  }
  const entries = Object.fromEntries(
    [...slugs, "tags/example"].map((slug) => [slug, { slug, title: slug, content: slug }]),
  )
  network.set(root + "static/contentIndex.json", Response.json(entries))
  const indexRevision = createHash("sha256").update(JSON.stringify(entries)).digest("hex")
  const cache = {
    async match(url: string) {
      return stored.get(url)?.clone()
    },
    async put(url: string, response: Response) {
      stored.set(url, response)
    },
    async delete(url: string) {
      return stored.delete(url)
    },
    async keys() {
      return [...stored.keys()].map((url) => new Request(url))
    },
  }
  const worker = gardenWorker(
    root,
    { assets, slugs, entrypoints: ["postscript.js"], indexRevision },
    async () => cache,
    async (input) => {
      const url = typeof input === "string" ? input : input.url
      const response = network.get(url)
      if (!response) throw new Error("offline")
      return response.clone()
    },
  )
  const send = (url: string, type = "CACHE_PAGE", at?: number) => worker.message({ type, url, at })
  return { worker, network, stored, cache, send, entries }
}

test("disconnected fetch rejects wrong documents and obsolete scripts without evicting other saves", async () => {
  const { worker, stored, network, send } = fixture()
  await worker.install()
  await send(beta)
  network.clear()
  for (const stale of [page("guides/beta"), page("guides/alpha", "postscript-old.js")]) {
    stored.set(alpha, stale)
    assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
    assert.match(await worker.intercept(new Request(alpha))!.then((r) => r.text()), /offline/)
    assert.match(await worker.intercept(new Request(beta))!.then((r) => r.text()), /guides\/beta/)
  }
})

test("a failed index refresh cannot certify or serve an old index, but keeps sound articles", async () => {
  const { worker, stored, network, send, entries } = fixture()
  await worker.install()
  await send(alpha)
  const url = root + "static/contentIndex.json"
  const good = stored.get(url)!
  network.clear()
  for (const stale of [
    Response.json({ ...entries, withdrawn: { slug: "withdrawn" } }),
    Response.json({ ...entries, "guides/alpha": { ...entries["guides/alpha"], title: "Old" } }),
    new Response("{", { headers: { "Content-Type": "application/json" } }),
  ]) {
    stored.set(url, stale)
    await worker.install()
    assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
    await assert.rejects(worker.intercept(new Request(url))!)
    assert.match(await worker.intercept(new Request(alpha))!.then((r) => r.text()), /guides\/alpha/)
  }
  stored.set(url, good)
  assert.equal((await send(alpha, "STATUS_PAGE")).available, true)
})

test("status verifies the right page, shell modules and index, not just a cache hit", async () => {
  const { worker, stored, network, send } = fixture()
  await worker.install()
  assert.equal((await send(alpha)).available, true)
  network.set(alpha, page("offline"))
  const failed = await send(alpha)
  assert.equal(failed.success, false)
  assert.equal(failed.available, true)
  stored.set(alpha, page("guides/beta"))
  assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
  stored.set(alpha, page("guides/alpha", "postscript-old.js"))
  assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
  stored.set(alpha, page("guides/alpha"))
  stored.delete(root + assets[2])
  assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
  stored.set(root + assets[2], network.get(root + assets[2])!)
  stored.set(root + "static/contentIndex.json", Response.json({}))
  assert.equal((await send(alpha, "STATUS_PAGE")).available, false)
})

test("blocked module, rejected article write and Retry report actual availability", async () => {
  const { worker, network, stored, cache, send } = fixture()
  const module = root + assets[2]
  const script = network.get(module)!
  network.delete(module)
  await worker.install()
  assert.equal((await send(alpha)).available, false)
  assert.ok(!stored.has(alpha))
  network.set(module, script)
  const put = cache.put
  cache.put = async (url, response) => {
    if (url === alpha) throw new Error("QuotaExceededError")
    await put(url, response)
  }
  assert.equal((await send(alpha)).available, false)
  assert.ok(!stored.has(alpha))
  cache.put = put
  assert.equal((await send(alpha)).available, true)
  assert.ok(stored.has(module))
  assert.ok(stored.has(alpha))
})

test("99/100/101 keys evict only the oldest nonessential page", async () => {
  const { worker, stored, send } = fixture()
  await worker.install()
  const shell = [...stored.keys()]
  for (let i = 0; stored.size < 99; i++) stored.set(root + i, page(String(i)))
  await send(alpha)
  assert.equal(stored.size, 100)
  assert.ok(stored.has(root + "0"))
  await send(beta)
  assert.equal(stored.size, 100)
  assert.ok(!stored.has(root + "0"))
  assert.ok([root + "1", ...shell, alpha, beta].every((url) => stored.has(url)))
})

test("remove wins against an in-flight put and a delayed older command", async () => {
  const { worker, cache, stored, send } = fixture()
  await worker.install()
  await send(beta)
  const started = Promise.withResolvers<void>()
  const resume = Promise.withResolvers<void>()
  const put = cache.put
  cache.put = async (url, response) => {
    started.resolve()
    await resume.promise
    await put(url, response)
  }
  const save = send(alpha, "CACHE_PAGE", 1)
  await started.promise
  const remove = send(alpha, "REMOVE_PAGE", 2)
  resume.resolve()
  await Promise.all([save, remove])
  await send(alpha, "CACHE_PAGE", 1)
  assert.ok(!stored.has(alpha))
  assert.ok(stored.has(beta))
})

test("only scoped public pages; connected 404 stays a 404, disconnected SPA gets the save", async () => {
  const { worker, network, stored, send } = fixture()
  await worker.install()
  const size = stored.size
  for (const path of [
    "../guides/alpha",
    "offline",
    "admin/index.htm",
    "guides%2falpha",
    "guides/alpha?token=1",
    "https://elsewhere.test/",
  ]) {
    assert.equal((await send(new URL(path, root).href)).success, false)
  }
  assert.equal(stored.size, size)
  assert.equal(worker.intercept(new Request(alpha, { method: "POST" })), undefined)
  assert.equal(worker.intercept(new Request(root + "admin/index.htm")), undefined)
  assert.equal(worker.intercept(new Request("https://elsewhere.test/")), undefined)
  await send(alpha)
  network.set(alpha, new Response("missing", { status: 404 }))
  assert.equal((await worker.intercept(new Request(alpha)))?.status, 404)
  network.clear()
  assert.match(await worker.intercept(new Request(alpha))!.then((r) => r.text()), /guides\/alpha/)
  assert.match(await worker.intercept(new Request(beta))!.then((r) => r.text()), /offline/)
})
