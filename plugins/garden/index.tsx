import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzComponent } from "../../quartz/components/types"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import type { QuartzPageTypePluginInstance } from "../../quartz/plugins/types"
import { legacySlug } from "./bookmarks"
import style from "./garden.scss"
// @ts-expect-error Quartz bundles inline scripts as text.
import script from "./garden.inline"

// Install before the button can be painted on a direct visit. Only mark
// the actual button, never a slug or a save/remove decision. The first nav
// replaces this temporary handler with the normal confirmation flow.
const earlyPlant = `document.currentScript.parentElement.onclick = event => {
  const button = event.target.closest(".bookmark-btn")
  if (button) button.ariaBusy = "true"
}`

const Plant: QuartzComponent = ({ fileData }) => {
  const { slug, relativePath } = fileData
  if (!slug || /^(index|tags)(\/|$)|\/index$/.test(slug)) return null
  return (
    <div class="plant">
      <script dangerouslySetInnerHTML={{ __html: earlyPlant }} />
      <button
        id="bookmark-btn"
        type="button"
        class="bookmark-btn"
        data-slug={slug}
        data-legacy-slug={relativePath ? legacySlug(relativePath) : slug}
        title="Save/Remove offline"
        aria-label="Plant"
        aria-pressed="false"
        aria-haspopup="dialog"
      >
        <svg
          class="bookmark-icon"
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
          <path d="M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3" />
          <path d="M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4" />
          <path d="M5 21h14" />
        </svg>
        <span class="bookmark-text">Plant</span>
      </button>
      <span class="plant-status" aria-live="polite" />
      <span role="alert" />
    </div>
  )
}
Plant.css = style
Plant.afterDOMLoaded = script

const Garden: QuartzComponent = ({ cfg }) => (
  <div class="popover-hint">
    <article>
      <p>
        Your Garden is private to this browser. Check each article’s offline status before
        disconnecting.
      </p>
    </article>
    <details id="reader-settings" class="reader-tools" hidden>
      <summary>Reading preferences &amp; Garden backup</summary>
      <label>
        <input type="checkbox" data-reader-enabled="" /> Remember reading positions and changes to
        saved articles
      </label>
      <p>
        Stored in this browser only. Pause anytime or clear reading data without removing saved
        articles.
      </p>
      <button type="button" data-reader-clear="">
        Clear reading data
      </button>
      <div hidden data-reader-ask="">
        <p>Clear all reading positions and update markers on this device?</p>
        <button type="button" data-reader-keep="">
          Cancel
        </button>{" "}
        <button type="button" data-reader-confirm="">
          Clear positions and markers
        </button>
      </div>
      <div data-reader-feedback="" role="status" />
      <div data-reader-transfer="" />
    </details>
    <div class="page-listing">
      <p id="bookmark-count" aria-live="polite" />
      <div id="bookmark-list-container" lang={cfg.locale} />
    </div>
  </div>
)

const Fallback: QuartzComponent = ({ cfg }) => {
  const home = new URL(`https://${cfg.baseUrl ?? "example.com"}`).pathname.replace(/\/?$/, "/")
  return (
    <article class="popover-hint">
      <h1>Internet Disconnected!</h1>
      <p>Check your connection and try again. You can still read articles saved for offline use.</p>
      <p>
        <a href={home + "bookmarks"}>Open Garden</a>
      </p>
      <a href={home}>Return to Homepage</a>
    </article>
  )
}

function virtualPage(
  slug: string,
  title: string,
  body: QuartzComponent,
): QuartzPageTypePluginInstance {
  return {
    name: slug,
    layout: slug,
    match: () => false,
    generate({ content }) {
      if (content.some(([, file]) => file.data.slug === slug)) {
        throw new Error(`Reserved reader route conflicts with a published page: ${slug}`)
      }
      return [{ slug, title, data: { unlisted: true } }]
    },
    body: () => body,
  }
}

export function applyGarden(config: QuartzConfig, layout: QuartzLayout): void {
  const { defaults, byPageType } = layout
  const pages = (config.plugins.pageTypes ??= [])
  pages.push(
    virtualPage("bookmarks", "Your Garden", Garden),
    virtualPage("offline", "Internet Disconnected!", Fallback),
  )
  defaults.header = [Plant, ...(defaults.header ?? [])]
  if (byPageType.content?.header) byPageType.content.header.unshift(Plant)
  byPageType.bookmarks = {
    header: [],
    beforeBody: defaults.beforeBody?.slice(0, 2), // Site breadcrumbs and title only.
    afterBody: defaults.afterBody?.filter((component) => component.displayName === "BackToTop"),
    right: [],
    ...byPageType.bookmarks,
  }
  byPageType.offline = {
    frame: "minimal",
    header: [],
    beforeBody: [],
    afterBody: [],
    left: [],
    right: [],
    ...byPageType.offline,
  }
}
