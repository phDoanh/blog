import { constants, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

// Only these unlinked assets are exceptions to Quartz's referenced-only policy.
const cmsFiles = ["index.htm", "config.yml"]

function inspectCms(root) {
  const admin = join(root, "admin")
  for (const dir of [join(root, "."), admin]) {
    const stat = lstatSync(dir, { throwIfNoEntry: false })
    if (stat && !stat.isDirectory()) throw new Error(`Unsafe CMS directory: ${dir}`)
  }
  return cmsFiles.map((name) => {
    const file = join(admin, name)
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error(`Unsafe CMS file: ${file}`)
    return { file, exists: Boolean(stat) }
  })
}

export default function BlogShell() {
  return {
    name: "BlogShell",
    async emit({ argv, cfg }) {
      if (cfg.configuration.publishAssets !== "referenced") return []

      const sources = inspectCms(argv.directory)
      if (!sources.some((source) => source.exists)) return []
      if (!sources.every((source) => source.exists)) {
        throw new Error("Incomplete CMS: expected both admin/index.htm and admin/config.yml")
      }

      const targets = inspectCms(argv.output)
      const contents = sources.map(({ file }) =>
        readFileSync(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW }),
      )
      mkdirSync(join(argv.output, "admin"), { recursive: true })
      return targets.map(({ file }, index) => {
        writeFileSync(file, contents[index], {
          flag: constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW,
        })
        return file
      })
    },
  }
}
