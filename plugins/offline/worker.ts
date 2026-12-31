export interface GardenBuild {
  indexRevision: string
  entrypoints: string[]
  assets: string[]
  slugs: string[]
}

interface PageCache {
  match(url: string): Promise<Response | undefined>
  put(url: string, response: Response): Promise<void>
  delete(url: string): Promise<boolean>
  keys(): Promise<readonly Request[]>
}

export interface Command {
  type: string
  url: string
  id?: string
  at?: number
}

const limit = 100
const index = "static/contentIndex.json"

// The only persistent writes are the build shell and explicit reader selections.
// Keep the cache outside v4's cleanup prefix, including during rollback.
export function gardenWorker(
  scope: string,
  build: GardenBuild,
  open: (name: string) => Promise<PageCache>,
  request: (input: string | Request, init?: RequestInit) => Promise<Response>,
) {
  const base = new URL(scope)
  const absolute = (path: string) => new URL(path, scope).href
  const cache = () => open("blog-garden-v5:" + base.pathname)
  const shell = new Set(
    ["", "bookmarks", "offline", index, ...build.entrypoints, ...build.assets].map(absolute),
  )
  const pages = new Map(build.slugs.map((slug) => [absolute(slug), slug]))
  const fallback = absolute("offline")
  const documents = new Map([
    [scope, "index"],
    [absolute("bookmarks"), "bookmarks"],
    [fallback, "offline"],
  ])

  function scoped(url: URL) {
    return (
      url.href.startsWith(scope) && !url.username && !url.password && !/%2f|%5c/i.test(url.pathname)
    )
  }

  async function valid(response: Response | undefined, url: string, slug?: string) {
    if (!response || response.status !== 200 || response.redirected) return false
    const type = response.headers.get("content-type") ?? ""
    if (url === absolute(index)) {
      if (!type.startsWith("application/json")) return false
      // Exact bytes reject malformed or superseded indexes even if all
      // current article keys still exist in an older cached copy.
      const digest = await crypto.subtle.digest("SHA-256", await response.arrayBuffer())
      return (
        Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join(
          "",
        ) === build.indexRevision
      )
    }
    const expected = documents.get(url) ?? slug
    if (expected) {
      if (!type.startsWith("text/html")) return false
      const html = await response.text()
      const identity = html.match(/<body\b[^>]*\bdata-slug="([^"]+)"/)?.[1]
      // A saved page from a previous release may reference an obsolete postscript.
      // Don't certify it using the new build's dependencies; let the reader Retry.
      return (
        identity === expected &&
        build.entrypoints.every((file) => html.includes(file)) &&
        (!slug || /<article\b[^>]*>\s*[\s\S]+?<\/article>/.test(html))
      )
    }
    if (url.endsWith(".js")) return /^(application|text)\/javascript\b/.test(type)
    if (url.endsWith(".css")) return type.startsWith("text/css")
    return url.endsWith(".svg") && type.startsWith("image/svg+xml")
  }

  async function download(url: string, slug?: string) {
    const response = await request(url, {
      mode: "same-origin",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    })
    if (!(await valid(response.clone(), url, slug))) throw new Error("Invalid offline response")
    return response
  }

  async function trim(store: PageCache) {
    const keys = await store.keys()
    const excess = keys.length - limit
    if (excess <= 0) return
    const oldest = keys.filter((key) => !shell.has(key.url)).slice(0, excess)
    await Promise.all(oldest.map((key) => store.delete(key.url)))
  }

  async function install() {
    const store = await cache()
    // A broken download must not overwrite a known-good cached response. Missing
    // dependencies remain visible to status checks and repairable through Retry.
    await Promise.allSettled([...shell].map(async (url) => store.put(url, await download(url))))
    await trim(store)
  }

  let checking: Promise<boolean> | undefined
  function shellReady(store: PageCache) {
    // Share concurrent checks from the Garden list, never a previous result.
    checking ??= Promise.all([...shell].map(async (url) => valid(await store.match(url), url)))
      .then((checks) => checks.every(Boolean))
      .catch(() => false)
      .finally(() => {
        checking = undefined
      })
    return checking
  }

  async function available(store: PageCache, url: string, slug: string) {
    return (await valid(await store.match(url), url, slug)) && (await shellReady(store))
  }

  // Dispatch order and completion order can differ across tabs. Mark the newest
  // intent before any await, and serialize the final put/delete (including trim).
  const latest = new Map<string, Command>()
  let writes = Promise.resolve()
  function commit(task: () => Promise<void>) {
    const result = writes.then(task)
    writes = result.catch(() => {})
    return result
  }

  async function message(command: Command) {
    const { type, url, id, at } = command
    const reply = (success: boolean, available = false) => ({
      id,
      url,
      success,
      available,
      version: 5,
    })
    if (type === "GARDEN_VERSION") return reply(true)
    if (typeof url !== "string" || !["CACHE_PAGE", "REMOVE_PAGE", "STATUS_PAGE"].includes(type))
      return reply(false)
    const target = new URL(url, scope)
    const key = target.href
    const slug = pages.get(key)
    if (!scoped(target) || !slug || shell.has(key)) return reply(false)
    if (type !== "STATUS_PAGE") {
      const prior = latest.get(key)?.at
      if (prior !== undefined && at !== undefined && at < prior) return reply(false)
      latest.set(key, command)
    }
    const store = await cache()
    if (type === "STATUS_PAGE") return reply(true, await available(store, key, slug))
    const current = () => latest.get(key) === command
    if (type === "REMOVE_PAGE") {
      await commit(async () => {
        if (current()) await store.delete(key)
      })
      return reply(current() && !(await store.match(key)))
    }
    try {
      if (!(await shellReady(store))) {
        await install()
        if (!(await shellReady(store))) return reply(false)
      }
      if (!current()) return reply(false)
      const page = await download(key, slug)
      await commit(async () => {
        if (!current()) return
        await store.put(key, page)
        await trim(store)
      })
      const ready = await available(store, key, slug)
      return reply(current() && ready, current() && ready)
    } catch {
      return reply(false, current() && (await available(store, key, slug)))
    }
  }

  async function cached(store: PageCache, key: string) {
    const hit = await store.match(key)
    if (hit && (await valid(hit.clone(), key, pages.get(key)))) return hit
  }

  function intercept(req: Request): Promise<Response> | undefined {
    if (req.method !== "GET" || req.headers.has("range") || req.headers.has("authorization")) return
    const url = new URL(req.url)
    if (!scoped(url)) return
    const path = url.pathname.slice(base.pathname.length)
    if (/^admin(?:\/|$)/.test(path)) return
    const navigation = req.mode === "navigate"
    const key = url.origin + url.pathname
    const page = documents.has(key) || pages.has(key)
    if (!(
      shell.has(key) ||
      (page && !req.destination) ||
      (navigation && !path.startsWith("static/"))
    ))
      return
    // Connected responses, including real 404s, always win. Never populate the
    // cache from ambient requests, SPA transitions, popovers or query strings.
    return request(req, { signal: AbortSignal.timeout(3000) }).catch(async (error) => {
      const store = await cache()
      const hit = page || shell.has(key) ? await cached(store, key) : undefined
      if (hit) return hit
      if (!navigation && !page) throw error
      // Direct visits need the correct base for relative script/style URLs.
      if (navigation && key !== fallback) return Response.redirect(fallback)
      return (
        (await cached(store, fallback)) ?? new Response("Internet Disconnected!", { status: 503 })
      )
    })
  }

  return { install, message, intercept }
}
