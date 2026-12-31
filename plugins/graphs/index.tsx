import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import { legacySlug } from "../garden/bookmarks"
import style from "./graphs.scss"
// @ts-expect-error Quartz bundles inline scripts as text.
import script from "./graphs.inline"

const ArticleLinksGraph: QuartzComponent = ({ fileData }) => {
  if (fileData.slug === "tags/explorable") return null
  return (
    <div
      class="graph"
      data-graph-owner="article"
      data-legacy-slug={fileData.relativePath ? legacySlug(fileData.relativePath) : fileData.slug}
    >
      <button
        type="button"
        class="graph-trigger-button"
        aria-label="See links"
        aria-haspopup="dialog"
        aria-expanded="false"
      >
        <svg
          aria-hidden="true"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
        <span class="graph-text">See links</span>
      </button>
      <dialog class="graph-container-outer" aria-label="Article links">
        <button type="button" class="graph-close-button" aria-label="Close Graph">
          <svg
            aria-hidden="true"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <path d="m18 6-12 12M6 6l12 12" />
          </svg>
        </button>
        <div class="graph-container" />
      </dialog>
    </div>
  )
}
ArticleLinksGraph.css = style
ArticleLinksGraph.afterDOMLoaded = script

function gardenMount(display: "desktop-only" | "mobile-only"): QuartzComponent {
  const GardenGraph: QuartzComponent = ({ cfg }) => {
    const root = new URL(`https://${cfg.baseUrl ?? "example.com"}`).pathname.replace(/\/?$/, "/")
    return (
      <div class={display}>
        <section class="graph" data-graph-owner="garden">
          <h3>Your Garden Graph</h3>
          <div class="graph-outer">
            <div class="graph-container" />
            <a
              class="graph-icon"
              aria-label="Open Garden"
              title="Open Garden"
              href={root + "bookmarks"}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6" />
                <path d="m21 3-9 9M15 3h6v6" />
              </svg>
            </a>
          </div>
        </section>
      </div>
    )
  }
  GardenGraph.css = style
  GardenGraph.afterDOMLoaded = script
  return GardenGraph
}

export function applyGraphs(_config: QuartzConfig, layout: QuartzLayout): void {
  const desktop = gardenMount("desktop-only")
  const mobile = gardenMount("mobile-only")

  function addMounts(slots: QuartzLayout["defaults"], defaults = false) {
    if (slots.header || defaults) {
      const header = [...(slots.header ?? [])]
      const reader = header.findIndex((component) => component.displayName === "ReaderMode")
      header.splice(reader < 0 ? header.length : reader, 0, ArticleLinksGraph)
      slots.header = header
    }
    if (slots.right || defaults) slots.right = [desktop, ...(slots.right ?? [])]
    if (slots.afterBody || defaults) {
      const after = [...(slots.afterBody ?? [])]
      const recent = after.findIndex((component) => component.displayName === "RecentNotes")
      after.splice(recent + 1, 0, mobile)
      slots.afterBody = after
    }
  }
  addMounts(layout.defaults, true)
  for (const [type, slots] of Object.entries(layout.byPageType)) {
    if (!["404", "offline", "bookmarks"].includes(type)) addMounts(slots)
  }
}
