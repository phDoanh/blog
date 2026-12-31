import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import { applyLegacyRoutes } from "./plugins/legacy-routes"
import { applyShell, configureShell } from "./plugins/site-shell"
import { applyMetadata } from "./plugins/site-meta"
import { applyTools } from "./plugins/article-tools"
import { applyResources } from "./plugins/resources"
import { applyGarden } from "./plugins/garden"
import { applyOffline } from "./plugins/offline"
import { applyGraphs } from "./plugins/graphs"
import { applyReader } from "./plugins/reader"

// Plugin options must be registered before the native components are instantiated.
configureShell()
const config = await loadQuartzConfig()
const slots = await loadQuartzLayout()
applyShell(config, slots)
applyMetadata(config, slots)
applyTools(config, slots)
applyResources(config, slots)
applyGarden(config, slots)
applyOffline(config, slots)
applyGraphs(config, slots)
applyReader(config, slots)
applyLegacyRoutes(config)

export default config
export const layout = await loadQuartzLayout(slots)
