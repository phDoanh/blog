import { type Author, uniqueAuthors, visibleAuthors } from "./contributors"

function showAuthors(container: HTMLElement, authors: Author[]) {
  const history = container.querySelector<HTMLAnchorElement>(".contributor-total")
  if (!history || !authors.length) {
    container.replaceChildren(message("Not found"))
    return
  }
  const { visible, hidden } = visibleAuthors(authors, Number(container.dataset.limit))
  const avatars = visible.map((author) => {
    const link = document.createElement("a")
    link.className = "contributor"
    link.href = author.link
    link.title = author.name
    link.target = "_blank"
    link.rel = "noopener noreferrer"
    const image = document.createElement("img")
    image.alt = author.name
    image.loading = "lazy"
    image.src = author.avatar
    link.append(image)
    return link
  })
  if (hidden > 0) {
    history.textContent = "+" + hidden
    history.title = "View " + hidden + " remaining contributors"
    history.setAttribute("aria-label", history.title)
  }
  container.replaceChildren(...avatars, history)
}

function message(text: string) {
  const p = document.createElement("p")
  p.textContent = text
  return p
}

async function loadAuthors(signal: AbortSignal) {
  // Only the current page header, not copies in search results or hover previews.
  // Both responsive mounts belong to the same source and share one response.
  const mounts = document.querySelectorAll<HTMLElement>(
    ".center > .page-header .contributors-container",
  )
  const url = mounts[0]?.dataset.githubApiUrl
  if (!url) return
  try {
    const response = await fetch(url, { signal })
    if (!response.ok) throw new Error("Commit history unavailable")
    const authors = uniqueAuthors(await response.json())
    if (signal.aborted) return
    for (const mount of mounts) showAuthors(mount, authors)
  } catch {
    if (signal.aborted) return
    for (const mount of mounts) mount.replaceChildren(message("Failed to load contributors"))
  }
}

function setupShare(signal: AbortSignal) {
  const button = document.querySelector<HTMLButtonElement>(".page-header header .share-button")
  const menu = document.getElementById("share-dropdown")
  const copy = document.getElementById("copy-link")
  const feedback = document.querySelector<HTMLElement>(".page-header header .copy-feedback")
  const url = button?.dataset.url
  if (!button || !menu || !copy || !feedback || !url) return

  const position = () => {
    if (!menu.classList.contains("active")) return
    const rect = button.getBoundingClientRect()
    const left =
      rect.left + menu.offsetWidth > window.innerWidth ? rect.right - menu.offsetWidth : rect.left
    const top =
      rect.bottom + menu.offsetHeight + 10 > window.innerHeight
        ? rect.top - menu.offsetHeight - 20
        : rect.bottom
    menu.style.left = Math.max(0, left) + "px"
    menu.style.top = Math.max(0, top) + "px"
  }
  const close = () => {
    menu.classList.remove("active")
    button.setAttribute("aria-expanded", "false")
  }
  button.addEventListener(
    "click",
    () => {
      const open = menu.classList.toggle("active")
      button.setAttribute("aria-expanded", String(open))
      position()
    },
    { signal },
  )
  document.addEventListener(
    "click",
    (event) => {
      if (
        event.target instanceof Node &&
        !button.contains(event.target) &&
        !menu.contains(event.target)
      )
        close()
    },
    { signal },
  )
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "Escape" && menu.classList.contains("active")) {
        close()
        button.focus()
      }
    },
    { signal },
  )
  window.addEventListener("resize", position, { signal })

  let hide: number | undefined
  copy.addEventListener(
    "click",
    async () => {
      let result = "Link copied!"
      try {
        await navigator.clipboard.writeText(url)
      } catch {
        result = "Could not copy link"
      }
      if (signal.aborted) return
      close()
      button.focus({ preventScroll: true })
      feedback.textContent = result
      const rect = button.getBoundingClientRect()
      feedback.style.top = Math.max(0, rect.top - 40) + "px"
      feedback.style.left =
        Math.max(0, Math.min(rect.left, innerWidth - feedback.offsetWidth)) + "px"
      feedback.classList.add("active")
      window.clearTimeout(hide)
      hide = window.setTimeout(() => feedback.classList.remove("active"), 2000)
    },
    { signal },
  )
  signal.addEventListener("abort", () => window.clearTimeout(hide))
}

// Quartz dispatches nav on the first load as well as after each SPA morph.
document.addEventListener("nav", () => {
  const controller = new AbortController()
  window.addCleanup(() => controller.abort())
  setupShare(controller.signal)
  void loadAuthors(controller.signal)
})
