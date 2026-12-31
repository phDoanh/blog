function syncReadingView() {
  const button = document.querySelector(".page-header .readermode")
  const active = document.documentElement.getAttribute("reader-mode") === "on"
  button?.classList.toggle("active", active)
  button?.setAttribute("aria-pressed", String(active))
}

function syncModeLabel() {
  const dark = document.documentElement.getAttribute("saved-theme") === "dark"
  const mode = document.querySelector(".sidebar .darkmode")
  mode?.setAttribute("aria-label", dark ? "Day mode" : "Night mode")
  mode?.querySelectorAll("svg").forEach((icon) => {
    const label = icon.classList.contains("dayIcon") ? "Night mode" : "Day mode"
    icon.setAttribute("aria-label", label)
    const title = icon.querySelector("title")
    if (title) title.textContent = label
  })
}

document.addEventListener("readermodechange", syncReadingView)
document.addEventListener("themechange", () => {
  document.body.classList.add("animation-ready")
  syncModeLabel()
})

document.addEventListener("nav", () => {
  syncReadingView()
  syncModeLabel()
  const search = document.querySelector<HTMLInputElement>(".sidebar .search-bar")
  if (search) search.placeholder = "Search for keyword or #tag"

  const progress = document.getElementById("progress")
  if (!progress) return
  const root = document.documentElement
  let last = root.scrollTop
  function update() {
    const position = root.scrollTop
    const range = root.scrollHeight - root.clientHeight
    const percent = range > 0 ? Math.round((position * 100) / range) : 0
    progress!.classList.toggle("visible", position > 300 && position <= last)
    progress!.style.background = `conic-gradient(var(--secondary) ${percent}%, var(--gray) ${percent}%)`
    last = position
  }
  function goUp() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    window.scrollTo({ top: 0, behavior: reduced ? "instant" : "smooth" })
    document.querySelector<HTMLElement>(".sidebar.left a")?.focus({ preventScroll: true })
  }
  update()
  window.addEventListener("scroll", update, { passive: true })
  window.addEventListener("resize", update)
  progress.addEventListener("click", goUp)
  window.addCleanup(() => {
    window.removeEventListener("scroll", update)
    window.removeEventListener("resize", update)
    progress.removeEventListener("click", goUp)
  })
})

export {}
