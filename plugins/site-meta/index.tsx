import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import { legacySlug } from "../legacy-routes"
import { excludeRootImage, legacyHeadings } from "./compatibility"
import { discussion, withMetadata, withNotFoundCopy } from "./components"
import { siteManifest } from "./manifest"
// @ts-ignore Quartz bundles .inline.ts imports as browser scripts.
import script from "./comments.inline"

export function applyMetadata(config: QuartzConfig, layout: QuartzLayout): void {
  const { emitters, transformers, pageTypes } = config.plugins
  emitters.push(siteManifest())
  const og = emitters.find((emitter) => emitter.name === "CustomOgImages")
  if (og) excludeRootImage(og)
  const notFound = pageTypes?.find((page) => page.name === "404")
  if (notFound) {
    const body = withNotFoundCopy(notFound.body(undefined))
    notFound.body = () => body
  }
  // Match v4's point in the pipeline, before math and syntax rendering.
  const gfm = transformers.findIndex((plugin) => plugin.name === "GitHubFlavoredMarkdown")
  if (gfm >= 0)
    transformers.splice(gfm + 1, 0, {
      name: "LegacyHeadingAliases",
      htmlPlugins: () => [() => legacyHeadings],
    })

  const Comments: QuartzComponent = (props) =>
    discussion(props, legacySlug(props.fileData, props.allFiles))
  Comments.afterDOMLoaded = script
  const slots = layout.defaults
  if (slots.head) slots.head = withMetadata(slots.head)
  slots.afterBody = [...(slots.afterBody ?? []), Comments]
  for (const override of Object.values(layout.byPageType)) {
    if (override.head) override.head = withMetadata(override.head)
    if (override.afterBody) override.afterBody = [...override.afterBody, Comments]
  }
}
