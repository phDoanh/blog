import { isAbsolute, join } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("../../", import.meta.url))
const directory = process.env.SITE_DIR ?? join(root, "public")
const port = Number(process.env.SITE_PORT ?? 4173)
if (!isAbsolute(directory)) throw new Error("SITE_DIR must be an absolute path")
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid SITE_PORT")
const baseURL = `http://127.0.0.1:${port}/blog/`

// Keep Quartz's type check independent of the optional local browser runner.
export default {
  testDir: ".",
  testMatch: /\.spec\.m?ts$/,
  outputDir: join(root, "prof", "playwright"),
  workers: 1,
  forbidOnly: true,
  reporter: "list",
  webServer: {
    cwd: root,
    env: { SITE_DIR: directory },
    command: `node tests/site/server.mjs "$SITE_DIR" ${port}`,
    url: baseURL,
    reuseExistingServer: false,
  },
  use: {
    baseURL,
    browserName: "chromium",
    colorScheme: "light",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    launchOptions: {
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    },
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    {
      name: "mobile",
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
    },
  ],
}
