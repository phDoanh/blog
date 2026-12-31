import { hasBookmark, readBookmarks, savedSlugs } from "../garden/bookmarks"
import { refreshCopy } from "../offline/client"
import { editReader, readReader, readerKey } from "./state"

type Index = Record<string, { filePath?: string; readerRevision?: string }>

export function updatedSlugs(index: Index): Set<string> {
  const { enabled, seen } = readReader()
  const changed = new Set<string>()
  if (enabled) {
    for (const slug of savedSlugs(index)) {
      const revision = index[slug]?.readerRevision
      if (revision && seen[slug] && seen[slug] !== revision) changed.add(slug)
    }
  }
  return changed
}

function saved(slug: string, legacy: string) {
  try {
    return hasBookmark(readBookmarks(localStorage), slug, legacy)
  } catch {
    return false
  }
}

export function mountArticleUpdates(
  slot: Pick<HTMLElement, "dataset">,
  slug: string,
  signal: AbortSignal,
): void {
  const revision = slot.dataset.readerRevision
  if (signal.aborted || !revision) return
  const plant = document.querySelector<HTMLElement>(".plant .bookmark-btn")
  const legacy = plant?.dataset.legacySlug ?? slug

  const remember = () => {
    if (!saved(slug, legacy)) return
    const state = readReader()
    if (state.enabled && state.seen[slug] !== revision) {
      editReader((next) => {
        next.seen[slug] = revision
      })
    }
  }

  // Record the revision actually planted, even on an immediate SPA departure.
  document.addEventListener(
    "bookmarkchange",
    (event) => {
      const { detail } = event as CustomEvent<{ slug: string; isRemoving: boolean }>
      if (detail.slug !== slug) return
      if (!detail.isRemoving) remember()
      else if (readReader().seen[slug])
        editReader((state) => {
          delete state.seen[slug]
        })
    },
    { signal },
  )

  // Never let an older cached page acknowledge a newer index revision.
  if (!saved(slug, legacy) || !readReader().enabled) return
  let cleared = false
  document.addEventListener(
    "readerchange",
    () => {
      cleared = true
    },
    { signal, once: true },
  )
  void fetchData.then(
    (index) => {
      if (!signal.aborted && !cleared && index[slug]?.readerRevision === revision) remember()
    },
    () => {
      /* No current index, so keep the previous baseline. */
    },
  )
}

// A repeat click after SPA navigation joins the same explicit download.
// Receipts, unlike the in-flight operation, belong to the current view only.
const refreshing = new Map<string, Promise<boolean>>()

export function mountUpdates(index: Index, signal: AbortSignal): void {
  const list = document.getElementById("bookmark-list-container")
  if (!list || signal.aborted) return
  const rows = new Map<string, HTMLElement>()
  const receipts = new Map<string, "pending" | "success" | "failure">()
  let changed: Set<string>

  function draw(slug: string) {
    const row = rows.get(slug)
    if (!row) return
    const available = row.querySelector('[data-offline-state="available"]')
    const receipt = receipts.get(slug)
    const pending = receipt === "pending"
    let controls = row.querySelector<HTMLElement>("[data-reader-update-controls]")
    if (!available && !changed.has(slug) && !receipt) {
      controls?.remove()
      return
    }
    if (!controls) {
      controls = document.createElement("div")
      controls.dataset.readerUpdateControls = ""
      const status = document.createElement("span")
      status.dataset.readerRefreshStatus = ""
      status.setAttribute("role", "status")
      controls.append(status)
      row.append(controls)
    }
    const badge = controls.querySelector("[data-reader-updated]")
    if (!changed.has(slug)) badge?.remove()
    else if (!badge) {
      const label = document.createElement("span")
      label.dataset.readerUpdated = ""
      label.textContent = "Updated since you planted"
      controls.prepend(label)
    }
    const status = controls.querySelector<HTMLElement>("[data-reader-refresh-status]")!
    let button = controls.querySelector<HTMLButtonElement>("[data-reader-refresh]")
    if (!available && !pending) button?.remove()
    else {
      if (!button) {
        button = document.createElement("button")
        button.dataset.readerRefresh = ""
        button.type = "button"
        status.before(button)
      }
      button.disabled = pending
      button.textContent = pending ? "Refreshing…" : "Refresh offline"
    }
    const message =
      receipt === "failure"
        ? "Could not refresh the offline copy."
        : receipt === "success" && available
          ? "Offline copy refreshed."
          : ""
    if (status.textContent !== message) status.textContent = message
  }

  const render = () => {
    changed = updatedSlugs(index)
    rows.clear()
    for (const item of list.querySelectorAll<HTMLElement>("li[data-reader-slug]")) {
      const slug = item.dataset.readerSlug
      const row = item.querySelector<HTMLElement>(".desc")
      if (!slug || !row || !index[slug]?.readerRevision) continue
      rows.set(slug, row)
      draw(slug)
    }
    for (const slug of receipts.keys()) if (!rows.has(slug)) receipts.delete(slug)
  }

  list.addEventListener(
    "click",
    async (event) => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest<HTMLButtonElement>("[data-reader-refresh]")
      const slug = button?.closest<HTMLElement>("li[data-reader-slug]")?.dataset.readerSlug
      if (
        !slug ||
        button?.disabled ||
        !rows.get(slug)?.querySelector('[data-offline-state="available"]') ||
        !savedSlugs(index).has(slug)
      )
        return
      receipts.set(slug, "pending")
      draw(slug)
      const request = refreshing.get(slug) ?? refreshCopy(slug).catch(() => false)
      refreshing.set(slug, request)
      const fresh = await request
      if (refreshing.get(slug) === request) refreshing.delete(slug)
      if (signal.aborted || !receipts.has(slug) || !savedSlugs(index).has(slug)) return
      // Refreshing is not reading. Leave the update marker until a real visit.
      receipts.set(slug, fresh ? "success" : "failure")
      draw(slug)
      document.dispatchEvent(new CustomEvent("readerrefresh", { detail: { slug } }))
    },
    { signal },
  )

  document.addEventListener(
    "readeroffline",
    (event) => {
      const { slug, available } = (event as CustomEvent<{ slug: string; available: boolean }>)
        .detail
      if (!available && receipts.get(slug) === "success") receipts.delete(slug)
      draw(slug)
    },
    { signal },
  )
  document.addEventListener("render", render, { signal })
  document.addEventListener("readerchange", render, { signal })
  window.addEventListener(
    "storage",
    ({ key }) => {
      if (key === readerKey || key === null) render()
    },
    { signal },
  )
  render()
}
