import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { once } from "node:events"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { get } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, test } from "node:test"
import { fileURLToPath } from "node:url"

let origin, cwd, child
const assets = {
  "sw.js": "text/javascript",
  "index.css": "text/css",
  "site.webmanifest": "application/manifest+json",
  "static/contentIndex.json": "application/json",
  "static/favicon.svg": "image/svg+xml",
  "static/font.woff2": "font/woff2",
  "admin/index.htm": "text/html",
}

before(async () => {
  cwd = await mkdtemp(join(tmpdir(), "site-server-"))
  const root = join(cwd, "output")
  for (const dir of ["nested/sw.js", "static", "admin"]) {
    await mkdir(join(root, dir), { recursive: true })
  }
  for (const path of [
    "index.html",
    "404.html",
    "nested/index.html",
    "nested/記事.html",
    "nested/Note.vi.html",
    "nested/sw.js.html",
    "nested/sw.js/index.html",
    ...Object.keys(assets),
  ]) {
    await writeFile(join(root, path), path)
  }
  await writeFile(join(cwd, "outside.html"), "outside")
  await symlink(cwd, join(root, "escape"), "dir")

  const script = fileURLToPath(new URL("./server.mjs", import.meta.url))
  child = spawn(process.execPath, [script, "output", "0"], {
    cwd,
    stdio: ["ignore", "pipe", "inherit"],
  })
  const line = await Promise.race([
    once(child.stdout, "data").then(([data]) => data.toString().trim()),
    once(child, "exit").then(([code]) => assert.fail(`server exited: ${code}`)),
  ])
  assert.match(line, /^http:\/\/127\.0\.0\.1:\d+\/blog\/$/)
  origin = new URL(line).origin
})

after(async () => {
  child?.kill()
  if (cwd) await rm(cwd, { recursive: true, force: true })
})

test("serves exact, extensionless and Unicode routes under /blog/", async () => {
  for (const [path, file] of [
    ["", "index.html"],
    ["nested/", "nested/index.html"],
    ["nested/記事", "nested/記事.html"],
    ["nested/Note.vi?lang=vi", "nested/Note.vi.html"],
    ["nested/Note.vi.html", "nested/Note.vi.html"],
  ]) {
    const response = await fetch(`${origin}/blog/${path}`)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get("cache-control"), "no-store")
    assert.match(response.headers.get("content-type"), /^text\/html/)
    assert.equal(await response.text(), file)
  }
  const directory = await fetch(`${origin}/blog/nested?q=1`)
  assert.equal(directory.url, `${origin}/blog/nested/?q=1`)
  assert.equal(await directory.text(), "nested/index.html")
})

test("assets have browser MIME types, no HTTP cache and no worker scope override", async () => {
  for (const [path, mime] of Object.entries(assets)) {
    const response = await fetch(`${origin}/blog/${path}`, { method: "HEAD" })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get("content-type").split(";")[0], mime)
    assert.equal(response.headers.get("cache-control"), "no-store")
    assert.equal(response.headers.get("service-worker-allowed"), null)
    assert.equal(await response.text(), "")
  }
  assert.equal(await (await fetch(`${origin}/blog/sw.js`)).text(), "sw.js")
})

test("missing pages and nested workers are not successful SPA fallbacks", async () => {
  for (const path of ["missing", "nested/sw.js", "nested/note.vi", "static/missing.json"]) {
    const response = await fetch(`${origin}/blog/${path}`)
    assert.equal(response.status, 404, path)
    assert.equal(await response.text(), "404.html")
  }
})

test("rejects wrong mounts, hosts, traversal, malformed paths and symlinks", async () => {
  // Send the original path, without the URL normalization fetch performs.
  for (const path of [
    "/",
    "/sw.js",
    "/blogs/index.html",
    "/blog/../outside.html",
    "/blog/%2e%2e/outside.html",
    "/blog/..%2Foutside.html",
    "/blog/..%5coutside.html",
    "/blog/escape/outside.html",
    "/blog/%",
    "/blog/index.html%00",
    "/blog/index.html",
  ]) {
    const headers = path === "/blog/index.html" ? { host: "wrong.test" } : {}
    const [response] = await once(get(origin, { path, headers }), "response")
    assert.ok([400, 404].includes(response.statusCode), path)
    response.resume()
  }
})
