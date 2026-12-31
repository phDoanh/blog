import {
  cloneElement,
  isValidElement,
  toChildArray,
  type ComponentChildren,
  type VNode,
} from "preact"
import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import type { PageGenerator } from "../../quartz/plugins/types"
import type { QuartzComponent } from "../../quartz/components/types"
import { componentRegistry } from "../../quartz/components/registry"
import { External } from "../../quartz/components/external"
import MobileOnly from "../../quartz/components/MobileOnly"
import { Date as DateDisplay, getDate } from "../../quartz/components/Date"
import { resolveRelative } from "../../quartz/util/path"
import { explorable, selectSiblings } from "./policy"
import { TagList, tagSpelling, withListTags, withTagTitles } from "./tags"
import style from "./shell.scss"
// @ts-expect-error Quartz bundles inline scripts as text.
import script from "./shell.inline"

export function configureShell(): void {
  componentRegistry.setOptionOverrides("@quartz-community/explorer", { filterFn: explorable })
  componentRegistry.setOptionOverrides("@quartz-community/tag-page", { prefixTags: true })
  componentRegistry.setOptionOverrides("@quartz-community/folder-page", { prefixFolders: true })
}

const DappledLight: QuartzComponent = () => (
  <div id="dappled-light" aria-hidden="true">
    <div id="glow" />
    <div id="glow-bounce" />
    <div class="perspective">
      <div id="leaves" />
      <div id="blinds">
        <div class="shutters">
          {Array.from({ length: 23 }, (_, i) => (
            <div class="shutter" key={i} />
          ))}
        </div>
        <div class="vertical">
          <div class="bar" />
          <div class="bar" />
        </div>
      </div>
    </div>
    <div id="progressive-blur">
      <div />
      <div />
    </div>
  </div>
)
DappledLight.css = style
DappledLight.afterDOMLoaded = script

const RecentNotes: QuartzComponent = ({ fileData, allFiles, cfg }) => {
  const slug = fileData.slug!
  const { pages, remaining, folder } = selectSiblings(slug, allFiles)
  if (!pages.length) return null
  return (
    <section class="recent-notes">
      <h2>Recent Articles</h2>
      <ul class="recent-ul">
        {pages.map((page) => (
          <li class="recent-li" key={page.slug}>
            <div class="section">
              <div class="desc">
                <h3>
                  <a href={resolveRelative(slug, page.slug!)} class="internal">
                    {page.frontmatter?.title ?? "Untitled"}
                  </a>
                </h3>
              </div>
              {page.dates && (
                <p class="meta">
                  <DateDisplay date={getDate(page)!} locale={cfg.locale} />
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      {remaining > 0 && (
        <p>
          <a class="internal" href={resolveRelative(slug, folder)}>
            See {remaining} more ...
          </a>
        </p>
      )}
    </section>
  )
}
RecentNotes.displayName = "RecentNotes"

export const BackToTop: QuartzComponent = () => (
  <button type="button" id="progress" aria-label="Back to top" title="Back to top">
    <span id="progress-value">
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="m5 12 7-7 7 7M12 19V5" />
      </svg>
    </span>
  </button>
)
BackToTop.displayName = "BackToTop"

// The native plugin still computes the localized reading time and date.
function withAuthorCaption(native: QuartzComponent): QuartzComponent {
  const ContentMeta: QuartzComponent = (props) => {
    const meta = native(props)
    if (!meta) return null
    const parts = toChildArray(meta.props.children)
    const time = parts.find((child) => isValidElement(child) && child.type === "span")
    const date = parts.find((child) => child !== time)
    return cloneElement(
      meta,
      {},
      time,
      date && <span>last updated on {date}</span>,
      <span>by author(s): </span>,
    )
  }
  return Object.assign(ContentMeta, native, { displayName: "ContentMeta" })
}

// Keep native ReaderMode's one toggle, event and navigation handling, but
// restore the blog's icon, visible label and accessible button name.
function withReaderLabel(native: QuartzComponent): QuartzComponent {
  const ReaderMode: QuartzComponent = (props) =>
    cloneElement(
      native(props),
      {
        type: "button",
        "aria-label": "Reading view",
        "aria-pressed": "false",
      },
      <svg
        class="readermode-icon"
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
        <path d="M12 7v14" />
        <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
      </svg>,
      <span class="readermode-text">Reading view</span>,
    )
  return Object.assign(ReaderMode, native, { displayName: "ReaderMode" })
}

function withExternalLinks(native: QuartzComponent): QuartzComponent {
  function links(child: ComponentChildren): ComponentChildren {
    if (!isValidElement(child)) return child
    const el = child as VNode<{ children?: ComponentChildren; target?: string; rel?: string }>
    if (el.type === "a") return cloneElement(el, { target: "_blank", rel: "noopener noreferrer" })
    return cloneElement(el, {}, toChildArray(el.props.children).map(links))
  }
  const Footer: QuartzComponent = (props) => links(native(props))
  return Object.assign(Footer, native)
}

export function applyShell(config: QuartzConfig, layout: QuartzLayout): void {
  config.plugins.transformers.push(tagSpelling)
  for (const type of config.plugins.pageTypes ?? []) {
    if (type.layout !== "folder" && type.layout !== "tag") continue
    if (type.layout === "tag" && type.generate)
      type.generate = withTagTitles(type.generate as PageGenerator)
    const body = type.body
    type.body = (opts) => withListTags(body(opts))
  }

  const defaults = layout.defaults
  for (const slots of [defaults, ...Object.values(layout.byPageType)]) {
    if (slots.beforeBody)
      slots.beforeBody = slots.beforeBody.map((component) => {
        switch (component.displayName ?? component.name) {
          case "TagList":
            return Object.assign(TagList, { css: component.css })
          case "ContentMetadata":
          case "ContentMeta":
            return withAuthorCaption(component)
          default:
            return component
        }
      })
    if (slots.header)
      slots.header = slots.header.map((component) =>
        (component.displayName ?? component.name) === "ReaderMode"
          ? withReaderLabel(component)
          : component,
      )
    if (slots.footer)
      slots.footer = slots.footer.map((component) =>
        (component.displayName ?? component.name) === "Footer"
          ? withExternalLinks(component)
          : component,
      )
  }

  // Both copies use the same native disclosure script. Quartz deduplicates
  // identical resources and the viewport wrappers expose only one at a time.
  defaults.beforeBody = [...(defaults.beforeBody ?? []), MobileOnly(External("TableOfContents"))]
  defaults.afterBody = [RecentNotes, ...(defaults.afterBody ?? []), BackToTop]
  defaults.footer = [...(defaults.footer ?? []), DappledLight]
}
