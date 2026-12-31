import { offline } from "../offline/client"
import {
  bookmarkKey,
  changeMembership,
  hasBookmark,
  legacySlug,
  newestFirst,
  readBookmarks,
  savedSlugs,
} from "./bookmarks"

type Page = {
  title: string
  filePath: string
  date?: string
  tags?: string[]
  tagLabels?: Record<string, string>
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}

function ask(removing: boolean, confirm: () => Promise<void>) {
  const dialog = element("dialog", "bookmark-modal")
  const title = element(
    "div",
    "bookmark-modal-title",
    removing ? "Uproot this article from your garden?" : "Plant this article in your garden?",
  )
  title.id = "bookmark-modal-title"
  dialog.setAttribute("aria-labelledby", title.id)
  const desc = element(
    "div",
    "bookmark-modal-desc",
    removing
      ? "This article will no longer be available offline."
      : "We’ll try to download this article to your device for offline reading.",
  )
  const buttons = element("div", "bookmark-modal-buttons")
  const cancel = element("button", "bookmark-modal-btn secondary", "Cancel")
  const accept = element("button", "bookmark-modal-btn primary", "Confirm")
  // The native close event can be deferred in a background tab. Release
  // this dialog immediately after an explicit action and also handle Escape.
  const dismiss = () => {
    dialog.close()
    dialog.remove()
  }
  cancel.onclick = dismiss
  accept.onclick = async () => {
    accept.disabled = cancel.disabled = true
    try {
      await confirm()
    } finally {
      dismiss()
    }
  }
  dialog.onclose = () => dialog.remove()
  buttons.append(cancel, accept)
  dialog.append(title, desc, buttons)
  document.body.append(dialog)
  dialog.showModal()
}

// Never persist an availability badge: even a previously verified copy may
// have been evicted. Other tabs receive a hint to recheck, not a receipt.
let updates: BroadcastChannel | undefined
try {
  updates = new BroadcastChannel("quartz-garden-offline")
} catch {
  // Focus, visibility and storage events still work without BroadcastChannel.
}

const downloads = new Map<string, Promise<boolean>>()

function requestCopy(slug: string) {
  const request = offline("save", slug).catch(() => false)
  downloads.set(slug, request)
  void request.then(() => {
    if (downloads.get(slug) !== request) return
    downloads.delete(slug)
    updates?.postMessage(slug)
  })
}

function listItem(root: string, slug: string, page: Page, locale: string) {
  const li = element("li", "section-li")
  li.dataset.readerSlug = slug
  const section = element("div", "section")
  const meta = element("p", "meta")
  const date = new Date(page.date ?? "")
  if (Number.isFinite(date.getTime())) {
    meta.textContent = date.toLocaleDateString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  }
  const desc = element("div", "desc")
  const heading = element("h3")
  const link = element("a", "internal", page.title || slug)
  link.href = root + slug
  heading.append(link)
  const status = element("div", "plant-status")
  status.setAttribute("aria-live", "polite")
  desc.append(heading, status)
  section.append(meta, desc)
  const tags = element("ul", "tags")
  for (const tag of page.tags ?? []) {
    if (slug === "resources-hub" || tag.toLowerCase() === "explorable") continue
    const item = element("li")
    const anchor = element("a", "internal tag-link", page.tagLabels?.[tag] ?? tag)
    anchor.href = root + "tags/" + tag
    item.append(anchor)
    tags.append(item)
  }
  if (tags.children.length) section.append(tags)
  li.append(section)
  return { li, status }
}

document.addEventListener("nav", () => {
  const plant = document.querySelector<HTMLButtonElement>(".plant .bookmark-btn")
  const list = document.getElementById("bookmark-list-container")
  const count = document.getElementById("bookmark-count")
  if (!plant && !list) return
  const { slug = "", legacySlug: legacy = slug } = plant?.dataset ?? {}
  const root = document.querySelector<HTMLMetaElement>('meta[name="blog-root"]')?.content ?? "/"
  const error = plant?.parentElement?.querySelector<HTMLElement>('[role="alert"]')
  const controller = new AbortController()
  const { signal } = controller
  window.addCleanup(() => {
    controller.abort()
    document.querySelector("dialog.bookmark-modal")?.remove()
  })

  let index: Record<string, Page> | undefined
  const states = new Map<string, HTMLElement>()

  function read() {
    try {
      return readBookmarks(localStorage)
    } catch {
      for (const node of [error, count]) {
        if (node) node.textContent = "Could not read saved articles."
      }
      return undefined
    }
  }

  function check(slug: string) {
    const container = states.get(slug)
    if (!container || signal.aborted) return
    const pending = downloads.get(slug)
    const status = element("span", "", pending ? "Saving offline…" : "Checking offline copy…")
    status.dataset.offlineState = "pending"
    container.replaceChildren(status)
    const request = pending ?? offline("status", slug).catch(() => false)
    void request.then((available) => {
      // The status node identifies this exact operation, including two
      // requests for the same article spanning removal and another save.
      if (signal.aborted || states.get(slug)?.firstChild !== status) return
      status.dataset.offlineState = available ? "available" : "unavailable"
      status.textContent = available ? "Available offline" : "Saved, not available offline"
      if (!available) {
        const retry = element("button", "offline-retry", "Retry")
        retry.onclick = () => {
          const keys = read()
          const source = index?.[slug]?.filePath
          const legacy = source ? legacySlug(source) : (plant?.dataset.legacySlug ?? slug)
          if (!keys || !hasBookmark(keys, slug, legacy)) return
          requestCopy(slug)
          check(slug)
        }
        container.append(retry)
      }
      if (list)
        document.dispatchEvent(new CustomEvent("readeroffline", { detail: { slug, available } }))
    })
  }

  function render() {
    if (signal.aborted) return
    const keys = read()
    if (!keys) return
    states.clear()
    if (plant) {
      const saved = hasBookmark(keys, slug, legacy)
      plant.classList.toggle("active", saved)
      plant.setAttribute("aria-pressed", String(saved))
      const status = plant.parentElement!.querySelector<HTMLElement>(".plant-status")!
      if (saved) states.set(slug, status)
      else {
        downloads.delete(slug)
        status.replaceChildren()
      }
    }
    if (list && count && index) {
      const pages = index
      const saved = [...savedSlugs(pages, keys)].sort((a, b) => newestFirst(pages[a], pages[b]))
      count.textContent = saved.length
        ? `${saved.length} article(s) in your garden.`
        : keys.length
          ? "Saved articles could not be found in the current index."
          : "There are no articles in your garden yet."
      const ul = element("ul", "section-ul")
      for (const slug of saved) {
        const { li, status } = listItem(root, slug, pages[slug], list.lang || "en-US")
        ul.append(li)
        states.set(slug, status)
      }
      list.replaceChildren(ul)
      // Quartz's native popover handler binds dynamic links on render.
      document.dispatchEvent(new CustomEvent("render", { detail: {} }))
    }
    recheck()
  }

  function recheck() {
    for (const slug of states.keys()) check(slug)
  }

  if (plant) {
    function activate() {
      if (error) error.textContent = ""
      const keys = read()
      if (!keys) return
      const isRemoving = hasBookmark(keys, slug, legacy)
      ask(isRemoving, async () => {
        function commit() {
          if (signal.aborted) return
          if (changeMembership(localStorage, slug, legacy, !isRemoving)) {
            if (isRemoving) {
              downloads.delete(slug)
              void offline("remove", slug).catch(() => false)
            } else requestCopy(slug)
            document.dispatchEvent(
              new CustomEvent("bookmarkchange", { detail: { slug, isRemoving } }),
            )
          }
          render()
        }
        // Serialize read/modify/write across supporting tabs without holding
        // the lock for the worker response or confirmation dialog.
        try {
          if (navigator.locks) await navigator.locks.request(bookmarkKey, commit)
          else commit()
        } catch {
          if (!signal.aborted && error) {
            error.textContent = isRemoving
              ? "Could not remove this article."
              : "Could not save this article."
          }
        }
      })
    }
    plant.parentElement!.onclick = null
    plant.addEventListener("click", activate, { signal })
    render()
    // Coalesce repeated early inputs. Read membership when opening the dialog
    // rather than trusting the initial markup or synthesizing another click.
    if (plant.ariaBusy === "true") {
      plant.ariaBusy = null
      activate()
    }
  }
  if (list && count) {
    document.addEventListener("readerimport", render, { signal })
    document.addEventListener(
      "readerrefresh",
      (event) => {
        const slug = (event as CustomEvent<{ slug: string }>).detail.slug
        check(slug)
        updates?.postMessage(slug)
      },
      { signal },
    )
    void fetchData
      .then((data) => {
        index = data
        render()
      })
      .catch(() => {
        if (!signal.aborted) count.textContent = "Failed to load bookmarks."
      })
  }

  addEventListener(
    "storage",
    (event) => {
      if (event.key === bookmarkKey || event.key === null) render()
    },
    { signal },
  )
  updates?.addEventListener("message", (event) => check(event.data), { signal })
  addEventListener("focus", recheck, { signal })
  addEventListener(
    "pageshow",
    (event) => {
      if (event.persisted) render()
    },
    { signal },
  )
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) recheck()
    },
    { signal },
  )
})
