import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import { markTables } from "./markers"
// @ts-expect-error Quartz bundles .inline.ts files as client script strings.
import resourcesScript from "./tables.inline"

const ResourceTables: QuartzComponent = () => null
ResourceTables.afterDOMLoaded = resourcesScript

export function applyResources(config: QuartzConfig, layout: QuartzLayout): void {
  config.plugins.transformers.push({
    name: "ResourceTables",
    htmlPlugins: () => [() => markTables],
  })
  layout.defaults.afterBody = [...(layout.defaults.afterBody ?? []), ResourceTables]
  for (const overrides of Object.values(layout.byPageType)) {
    if (overrides.afterBody) overrides.afterBody = [...overrides.afterBody, ResourceTables]
  }
}
