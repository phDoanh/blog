import { createHash } from "node:crypto"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import { serializeContentIndex } from "../../quartz/plugins/builtins/contentIndex"
import { write } from "../../quartz/plugins/emitters/helpers"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import type { BuildCtx } from "../../quartz/util/ctx"
import type { FullSlug } from "../../quartz/util/path"
import type { GardenBuild } from "./worker"
// @ts-expect-error Quartz's inline loader supplies the bundled browser source as a string.
import registration from "./register.inline"
// @ts-expect-error Quartz's inline loader bundles this as standalone service worker source.
import worker from "./worker.inline"

const Registration: QuartzComponent = () => null
Registration.afterDOMLoaded = registration

async function serviceWorker(ctx: BuildCtx) {
  const names = ctx.hashedResourceNames
  if (!names || !ctx.contentIndex) throw new Error("Missing Quartz resources for offline reading")
  const entrypoints = new Set([...Object.values(names), ...(ctx.componentCssMap?.values() ?? [])])
  const assets = new Set(ctx.extractedInlineResources?.values())
  if (ctx.iconSprite) assets.add(ctx.iconSprite.file)
  // In production the postscript is a module loader, not a self-contained
  // bundle. Only include this build's imports, never stale files on disk.
  const postscript = await readFile(join(ctx.argv.output, names["postscript.js"]), "utf8")
  for (const [, script] of postscript.matchAll(/import\("\.\/(static\/scripts\/[^"]+\.js)"\)/g)) {
    assets.add(script)
  }
  const slugs = [...ctx.contentIndex.keys()].filter(
    (slug) => slug !== "index" && !slug.endsWith("/index") && !slug.startsWith("tags/"),
  )
  // Match the full published index, including metadata-only edits and withdrawals.
  const indexRevision = createHash("sha256")
    .update(serializeContentIndex(new Map(ctx.contentIndex)))
    .digest("hex")
  const build: GardenBuild = {
    entrypoints: [...entrypoints],
    assets: [...assets],
    slugs,
    indexRevision,
  }
  return ["const gardenBuild = " + JSON.stringify(build) + ";", worker].join("\n")
}

export function applyOffline(config: QuartzConfig, _layout: QuartzLayout): void {
  config.plugins.emitters.push({
    name: "GardenOffline",
    getQuartzComponents: () => [Registration],
    async *emit(ctx) {
      yield write({ ctx, slug: "sw" as FullSlug, ext: ".js", content: await serviceWorker(ctx) })
    },
  })
}
