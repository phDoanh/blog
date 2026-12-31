import { loadQuartzConfig, loadQuartzLayout } from "./quartz/plugins/loader/config-loader"
import { applyLegacyRoutes } from "./plugins/legacy-routes"

const config = await loadQuartzConfig()
applyLegacyRoutes(config)
export default config
export const layout = await loadQuartzLayout()
