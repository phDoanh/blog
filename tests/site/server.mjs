import { readdir, readFile, realpath } from "node:fs/promises"
import { createServer } from "node:http"
import { extname, join } from "node:path"

const [, , output, port = "4173"] = process.argv
if (!output || !/^\d+$/.test(port) || Number(port) > 65535) {
  throw new Error("Usage: node tests/site/server.mjs <site-output> [port]")
}

const types = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
  ".yml": "application/yaml",
  ".yaml": "application/yaml",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
  ".wasm": "application/wasm",
}

// Index a frozen build once. Only real files become routes; never join a request
// path to the filesystem or follow a symlink out of the artifact.
const files = new Map()
async function index(directory, prefix) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    const route = prefix + entry.name
    if (entry.isDirectory()) await index(path, route + "/")
    if (entry.isFile()) files.set(route, path)
  }
}
await index(await realpath(output), "/blog/")

const server = createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store")
  if (req.headers.host !== `127.0.0.1:${req.socket.localPort}`) {
    return res.writeHead(400).end()
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.writeHead(405, { Allow: "GET, HEAD" }).end()
  }
  const [raw] = req.url.split("?", 1)
  if (!raw.startsWith("/blog/")) return res.writeHead(404).end()
  let route
  try {
    route = decodeURIComponent(raw)
  } catch {
    return res.writeHead(400).end()
  }
  if (/[\\\0]/.test(route) || /%2f/i.test(raw)) return res.writeHead(400).end()

  let file = files.get(route)
  if (route.endsWith("/")) {
    file = files.get(route + "index.html")
  } else if (!file) {
    // Dotted locale slugs are pages, but a missing script must never alias HTML.
    const suffix = extname(route)
    if (!suffix || suffix === ".vi") {
      file = files.get(route + ".html")
      if (!file && files.has(route + "/index.html")) {
        const location = raw + "/" + req.url.slice(raw.length)
        return res.writeHead(301, { Location: location }).end()
      }
    }
  }

  const status = file ? 200 : 404
  file ??= files.get("/blog/404.html")
  if (!file) return res.writeHead(404).end()
  try {
    const body = await readFile(file)
    res.writeHead(status, {
      "Content-Type": types[extname(file).toLowerCase()] ?? "application/octet-stream",
      "Content-Length": body.length,
    })
    res.end(req.method === "HEAD" ? undefined : body)
  } catch (error) {
    console.error(error)
    res.writeHead(500).end()
  }
})

server.listen(Number(port), "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${server.address().port}/blog/`)
})
