import { test as base, expect } from "playwright/test"

export { expect }
export const site = "https://phdoanh.github.io/blog/"
export const commits = "https://api.github.com/repos/PhDoanh/content/commits"

// Only the harness origin can receive network traffic. Giscus, social shares and
// the CMS are configuration checks, not live integrations or write exercises.
export const test = base.extend({
  context: async ({ context, baseURL }, use) => {
    if (!baseURL || !/^http:\/\/127\.0\.0\.1:\d+\/blog\/$/.test(baseURL)) {
      throw new Error("Expected the loopback /blog/ server")
    }
    const origin = new URL(baseURL).origin
    await context.routeWebSocket("**/*", (socket) => socket.close())
    await context.route("**/*", async (route) => {
      const request = route.request()
      if (!["GET", "HEAD"].includes(request.method())) return route.abort()
      const url = new URL(request.url())
      if (url.origin === origin) return route.continue()
      if (url.origin + url.pathname === commits) {
        return route.fulfill({ json: [], headers: { "Access-Control-Allow-Origin": origin } })
      }
      // v4 embeds absolute URLs. Resolve only these three vendored assets
      // against the served build, without following redirects.
      if (
        url.origin === new URL(site).origin &&
        /^\/blog\/static\/tabulator(?:\.min\.(?:js|css)|-quartz\.css)$/.test(url.pathname)
      ) {
        const response = await context.request.get(origin + url.pathname, { maxRedirects: 0 })
        if (!response.ok()) throw new Error(`Missing local asset: ${url.pathname}`)
        return route.fulfill({ response })
      }
      return route.abort()
    })
    await use(context)
  },
})
