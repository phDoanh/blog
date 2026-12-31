import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import { resolveRelative } from "../../quartz/util/path"
import { suggest } from "./next"
import { revision } from "./revision"
import style from "./reader.scss"
// @ts-expect-error Quartz bundles inline scripts as text.
import script from "./reader.inline"

function isArticle(slug?: string) {
  return slug && !/^(index|tags|bookmarks|offline|404)(\/|$)|\/index$/.test(slug)
}

const Resume: QuartzComponent = ({ fileData }) => {
  if (!isArticle(fileData.slug) || fileData.unlisted || !fileData.relativePath) return null
  return (
    <div
      id="reader-resume"
      class="reader-tools"
      data-reader-slug={fileData.slug}
      data-reader-revision={revision(fileData.text ?? "")}
    />
  )
}
Resume.displayName = "ReaderResume"
Resume.css = style
Resume.afterDOMLoaded = script

const Next: QuartzComponent = ({ fileData, allFiles }) => {
  const next = suggest(fileData, allFiles)
  if (!next || !fileData.slug) return null
  return (
    <aside data-reader-next="" aria-label={next.label}>
      <span>{next.label}</span>
      <a class="internal" href={resolveRelative(fileData.slug, next.slug)}>
        {next.title}
      </a>
      <p>{next.reason}</p>
    </aside>
  )
}
Next.displayName = "ReaderNext"

export function applyReader(config: QuartzConfig, layout: QuartzLayout) {
  config.plugins.transformers.push({
    name: "ReaderRevision",
    extendContentIndex({ entry }) {
      if (isArticle(entry.slug)) return { readerRevision: revision(entry.content) }
    },
  })
  for (const slot of [layout.defaults, layout.byPageType.content]) {
    if (!slot) continue
    if (slot.beforeBody) slot.beforeBody = [...slot.beforeBody, Resume]
    if (slot.afterBody) slot.afterBody = [Next, ...slot.afterBody]
  }
}
