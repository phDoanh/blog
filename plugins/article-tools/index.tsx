import type { QuartzConfig } from "../../quartz/cfg"
import type { QuartzLayout } from "../../quartz/plugins/loader/config-loader"
import type { QuartzComponent } from "../../quartz/components/types"
import DesktopOnly from "../../quartz/components/DesktopOnly"
import MobileOnly from "../../quartz/components/MobileOnly"
import Flex from "../../quartz/components/Flex"
import { editUrl, historyUrls } from "./source"
import {
  CopyIcon,
  EditIcon,
  FacebookIcon,
  HistoryIcon,
  LinkedInIcon,
  RedditIcon,
  ShareIcon,
} from "./icons"
import styles from "./tools.scss"
// @ts-expect-error Quartz's inline loader bundles this browser module as text.
import script from "./tools.inline.ts"

const networks = [
  {
    name: "Facebook",
    Icon: FacebookIcon,
    endpoint: "https://www.facebook.com/sharer/sharer.php?u=",
  },
  {
    name: "LinkedIn",
    Icon: LinkedInIcon,
    endpoint: "https://www.linkedin.com/sharing/share-offsite/?url=",
  },
  { name: "Reddit", Icon: RedditIcon, endpoint: "https://www.reddit.com/submit?url=" },
]

function siteBase(baseUrl?: string): string {
  return baseUrl ? "https://" + baseUrl.replace(/\/+$/, "") + "/" : "/"
}

const MediaShare: QuartzComponent = ({ cfg, fileData }) => {
  const url = siteBase(cfg.baseUrl) + fileData.slug
  return (
    <>
      <button
        type="button"
        class="share-button"
        aria-label="Share"
        aria-controls="share-dropdown"
        aria-expanded="false"
        data-url={url}
        data-platforms={JSON.stringify(networks.map(({ name }) => name.toLowerCase()))}
        data-show-copy="true"
        data-locale={cfg.locale}
      >
        <ShareIcon />
        <span class="share-text">Share</span>
      </button>
      <div class="share-dropdown" id="share-dropdown">
        {networks.map(({ name, Icon, endpoint }) => (
          <a
            class="share-option"
            href={endpoint + encodeURIComponent(url)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon />
            <span>{name}</span>
          </a>
        ))}
        <button type="button" class="share-option copy-link" id="copy-link">
          <CopyIcon />
          <span>Copy Link</span>
        </button>
      </div>
      <div class="copy-feedback" role="status" />
    </>
  )
}
MediaShare.displayName = "MediaShare"
MediaShare.css = styles
MediaShare.afterDOMLoaded = script

const EditThisPage: QuartzComponent = ({ cfg, fileData }) => {
  const href = editUrl(siteBase(cfg.baseUrl), fileData.slug ?? "", fileData.relativePath)
  if (!href) return null
  return (
    <a
      href={href}
      class="edit-page-btn"
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Edit"
      role="button"
    >
      <EditIcon />
      <span class="edit-text">Edit</span>
    </a>
  )
}
EditThisPage.displayName = "EditThisPage"

function contributors(limit: number): QuartzComponent {
  return function GitHubContributors({ fileData }) {
    const path = fileData.relativePath
    if (!path) return null
    const { api, blame } = historyUrls(path)
    return (
      <div class="contributors">
        <div
          class="contributors-container"
          data-github-api-url={api}
          data-limit={limit}
          data-blame-url={blame}
          data-repo-owner="PhDoanh"
          data-repo-name="content"
          data-file-path={path}
        >
          <p>Loading contributors...</p>
          <a
            class="contributor contributor-total"
            href={blame}
            target="_blank"
            rel="noopener noreferrer"
            title="Revision History"
            aria-label="Revision History"
          >
            <HistoryIcon />
          </a>
        </div>
      </div>
    )
  }
}

export function applyTools(_config: QuartzConfig, layout: QuartzLayout): void {
  const desktop = DesktopOnly(contributors(5))
  const mobile = MobileOnly(contributors(20))
  function insert(slots: QuartzLayout["defaults"], list: boolean) {
    const header = slots.header
    if (header?.length) {
      const reader = header.findIndex((c) => c.displayName === "ReaderMode")
      header.splice(reader < 0 ? header.length : reader, 0, MediaShare, EditThisPage)
    }
    const before = slots.beforeBody
    if (!before) return
    const meta = before.findIndex((c) => c.displayName === "ContentMeta")
    if (meta < 0) return
    const row = Flex({
      components: [{ Component: before[meta], grow: true }, { Component: desktop }],
    })
    before.splice(meta, 1, row, ...(list ? [] : [mobile]))
  }
  insert(layout.defaults, false)
  for (const [type, slots] of Object.entries(layout.byPageType)) {
    insert(slots, type === "tag" || type === "folder")
  }
}
