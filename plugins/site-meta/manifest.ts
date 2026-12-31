import { write } from "../../quartz/plugins/emitters/helpers"
import type { QuartzEmitterPluginInstance } from "../../quartz/plugins/types"
import type { FullSlug } from "../../quartz/util/path"

// The head advertises this file on every page, including the 404. Its URLs
// resolve against the manifest itself, independently of any offline worker.
export function siteManifest(): QuartzEmitterPluginInstance {
  return {
    name: "SiteManifest",
    getQuartzComponents: () => [],
    async *emit(ctx) {
      const color = ctx.cfg.configuration.theme.colors.lightMode.lightgray
      const manifest = {
        name: "BlogbyD",
        short_name: "BlogbyD",
        description: "Vườn công nghệ số được trồng và chăm sóc bởi Doanh",
        theme_color: color,
        background_color: color,
        display: "standalone",
        start_url: "./",
        scope: "./",
        icons: [
          {
            src: "./static/web-app-manifest-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "./static/web-app-manifest-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
        screenshots: [
          {
            src: "./static/screenshot-desktop.png",
            sizes: "1280x613",
            type: "image/png",
            form_factor: "wide",
          },
          { src: "./static/screenshot-mobile.png", sizes: "640x1081", type: "image/png" },
        ],
      }
      yield write({
        ctx,
        slug: "site" as FullSlug,
        ext: ".webmanifest",
        content: JSON.stringify(manifest),
      })
    },
  }
}
