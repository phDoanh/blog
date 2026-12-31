import { bookmarkKey, savedSlugs } from "../garden/bookmarks"
import { articleGraph, gardenGraph, identity, visit, type GraphIndex } from "./model"
import { renderGraph } from "./view"

function recordVisit(current: string, legacy: string) {
  const key = "graph-visited"
  let visited = new Set([current])
  try {
    const result = visit(localStorage.getItem(key), current, legacy)
    visited = result.visited
    if (result.write) localStorage.setItem(key, result.write)
  } catch {
    // Blocked storage must not disable the article links or the Garden link.
  }
  return visited
}

let page: AbortController | undefined
document.addEventListener("nav", ({ detail }) => {
  page?.abort()
  const lifetime = new AbortController()
  page = lifetime
  const { signal } = lifetime
  window.addCleanup(() => lifetime.abort())
  const article = document.querySelector<HTMLElement>('[data-graph-owner="article"]')
  const gardens = document.querySelectorAll<HTMLElement>('[data-graph-owner="garden"]')
  if (!article && !gardens.length) return

  const current = identity(detail.url)
  const visited = recordVisit(current, identity(article?.dataset.legacySlug || detail.url))
  const root = document.querySelector<HTMLMetaElement>('meta[name="blog-root"]')?.content ?? "/"
  let index: GraphIndex | undefined
  const refresh: (() => void)[] = []

  function mount(owner: HTMLElement, dialog?: HTMLDialogElement) {
    const container = owner.querySelector<HTMLElement>(".graph-container")!
    let width = 0
    let height = 0
    function clear() {
      width = height = 0
      container.replaceChildren()
    }
    function draw(force = false) {
      if (signal.aborted || !index || !owner.isConnected) return
      const w = container.clientWidth
      const h = container.clientHeight
      if (!w || !h || (dialog && !dialog.open)) return clear()
      if (!force && width === w && height === h) return
      const focused = container.contains(document.activeElement)
        ? (document.activeElement as HTMLElement).dataset.nodeId
        : undefined
      clear()
      width = w
      height = h
      const graph = dialog ? articleGraph(index, current) : gardenGraph(index, savedSlugs(index))
      renderGraph(container, graph, root, current, visited)
      if (focused) {
        const links = container.querySelectorAll<HTMLAnchorElement>("a[data-node-id]")
        Array.from(links)
          .find((link) => link.dataset.nodeId === focused)
          ?.focus({ preventScroll: true })
      }
    }

    // A CSS breakpoint hides one Garden slot and reveals the other. Only the
    // slot with an actual layout box owns a rendered surface.
    const observer = new ResizeObserver(() => draw())
    observer.observe(container)
    refresh.push(draw)
    signal.addEventListener("abort", () => {
      observer.disconnect()
      clear()
      dialog?.close()
    })
    if (!dialog) {
      document.addEventListener("bookmarkchange", () => draw(true), { signal })
      document.addEventListener("readerimport", () => draw(true), { signal })
      window.addEventListener(
        "storage",
        ({ key }) => {
          if (key === bookmarkKey || key === null) draw(true)
        },
        { signal },
      )
      return
    }

    const trigger = owner.querySelector<HTMLButtonElement>(".graph-trigger-button")!
    const close = owner.querySelector<HTMLButtonElement>(".graph-close-button")!
    const hide = () => {
      dialog.close()
      dialog.classList.remove("active")
      trigger.setAttribute("aria-expanded", "false")
      clear()
      trigger.focus({ preventScroll: true })
    }
    trigger.addEventListener(
      "click",
      () => {
        dialog.showModal()
        dialog.classList.add("active")
        trigger.setAttribute("aria-expanded", "true")
        close.focus({ preventScroll: true })
        draw()
      },
      { signal },
    )
    close.addEventListener("click", hide, { signal })
    dialog.addEventListener(
      "cancel",
      (event) => {
        event.preventDefault()
        hide()
      },
      { signal },
    )
  }

  if (article) mount(article, article.querySelector<HTMLDialogElement>("dialog")!)
  for (const garden of gardens) mount(garden)
  // Quartz shares one index request across the entire SPA. An old page may
  // have been closed, replaced, or even had its DOM recycled by the router.
  void fetchData.then((data) => {
    if (signal.aborted) return
    index = data
    for (const draw of refresh) draw()
  })
})
