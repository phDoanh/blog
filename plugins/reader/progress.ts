import { editReader, readReader, type Progress } from "./state"

export function readingPosition(top: number, height: number, viewport: number, reading: boolean) {
  if (height < viewport * 2 || -top < viewport / 3) return
  if (top + height <= viewport + 1) return reading ? 1 : undefined
  return -top / (height - viewport)
}

export function resumeHeading<T extends { id: string; top: number }>(
  sections: T[],
  heading: string,
  offset: number,
) {
  return sections.find((s) => s.id === heading) ?? sections.findLast((s) => s.top <= offset)
}

function sectionsOf(article: HTMLElement) {
  return Array.from(article.querySelectorAll<HTMLElement>(":is(h1,h2,h3,h4,h5,h6)[id]"))
    .filter(
      (el) => el.id && el.id.length <= 512 && el.getClientRects().length && el.textContent?.trim(),
    )
    .map((el) => ({ el, id: el.id, top: el.getBoundingClientRect().top }))
}

function offerResume(
  slot: HTMLElement,
  article: HTMLElement,
  saved: Progress,
  signal: AbortSignal,
  forget: () => void,
) {
  const { top, height } = article.getBoundingClientRect()
  if (
    location.hash ||
    window.scrollY > 0 ||
    height < 2 * innerHeight ||
    saved.fraction <= 0 ||
    saved.fraction >= 1
  )
    return
  const section = resumeHeading(
    sectionsOf(article),
    saved.heading,
    top + saved.fraction * (height - innerHeight),
  )
  const lang = document.documentElement.lang.split("-")[0]
  const [label, clear] =
    lang === "vi"
      ? ["Đọc tiếp", "Xóa tiến độ"]
      : lang === "ja"
        ? ["続きを読む", "読書位置を削除"]
        : ["Continue reading", "Forget progress"]
  const resume = document.createElement("button")
  const dismiss = document.createElement("button")
  resume.type = dismiss.type = "button"
  resume.dataset.resume = ""
  dismiss.dataset.forget = ""
  resume.textContent =
    label + ": " + (section?.el.textContent?.trim() ?? Math.round(saved.fraction * 100) + "%")
  dismiss.textContent = clear
  resume.addEventListener(
    "click",
    () => {
      if (section) {
        section.el.tabIndex = -1
        section.el.focus({ preventScroll: true })
        section.el.scrollIntoView({ behavior: "instant" })
      } else {
        const rect = article.getBoundingClientRect()
        window.scrollBy({
          top: rect.top + saved.fraction * (rect.height - innerHeight),
          behavior: "instant",
        })
      }
    },
    { signal },
  )
  dismiss.addEventListener("click", forget, { signal })
  slot.replaceChildren(resume, dismiss)
}

export function mountProgress(
  slot: HTMLElement,
  article: HTMLElement,
  slug: string,
  signal: AbortSignal,
): void {
  slot.replaceChildren()
  const state = readReader()
  if (!state.enabled) return
  let reading = false
  let pending: { fraction: number; y: number } | undefined
  let timer: number | undefined
  function flush() {
    window.clearTimeout(timer)
    timer = undefined
    const entry = pending
    pending = undefined
    if (!entry) return
    const offset = entry.y - window.scrollY + innerHeight / 5
    const heading = resumeHeading(sectionsOf(article), "", offset)?.id ?? ""
    editReader((db) => {
      if (db.enabled)
        db.progress[slug] = { heading, fraction: entry.fraction, updatedAt: Date.now() }
    })
  }
  function forget() {
    pending = undefined
    reading = false
    editReader((db) => {
      if (db.enabled) delete db.progress[slug]
    })
    slot.replaceChildren()
  }
  let saved: Progress | undefined = state.progress[slug]
  function offerAtTop() {
    if (saved && window.scrollY === 0) {
      offerResume(slot, article, saved, signal, forget)
      saved = undefined
    }
  }
  offerAtTop()

  // A slow compositor can leave a long gap between fragment scroll events.
  // Wait for reader intent rather than racing the browser with a timeout.
  let hash = location.hash
  let y = window.scrollY
  let jumping = !!hash
  function manual() {
    hash = location.hash
    jumping = false
  }
  for (const event of ["wheel", "touchmove", "pointerdown"]) {
    window.addEventListener(event, manual, { passive: true, signal })
  }
  window.addEventListener(
    "keydown",
    (event) => {
      if ([" ", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(event.key))
        manual()
    },
    { signal },
  )
  window.addEventListener(
    "scroll",
    () => {
      const down = window.scrollY > y
      y = window.scrollY
      if (hash !== location.hash) {
        hash = location.hash
        jumping = true
        reading = false
      }
      if (jumping) return
      // SPA navigation may still be scrolling to the top when the page mounts.
      if (!down) return offerAtTop()
      saved = undefined
      const { top, height } = article.getBoundingClientRect()
      const fraction = readingPosition(top, height, innerHeight, reading)
      if (fraction === undefined) return
      if (fraction === 1) return forget()
      reading = true
      pending = { fraction, y }
      timer ??= window.setTimeout(flush, 150)
    },
    { passive: true, signal },
  )
  window.addEventListener("pagehide", flush, { signal })
  signal.addEventListener("abort", flush, { once: true })
}
