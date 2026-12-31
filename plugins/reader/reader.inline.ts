import { mountProgress } from "./progress"
import { editReader, emptyReader, readReader, readerKey } from "./state"
import { mountTransfer } from "./transfer"
import { mountArticleUpdates, mountUpdates } from "./updates"

function settings(panel: HTMLElement, signal: AbortSignal) {
  const enabled = panel.querySelector<HTMLInputElement>("[data-reader-enabled]")!
  const clear = panel.querySelector<HTMLButtonElement>("[data-reader-clear]")!
  const ask = panel.querySelector<HTMLElement>("[data-reader-ask]")!
  const confirm = panel.querySelector<HTMLButtonElement>("[data-reader-confirm]")!
  const cancel = panel.querySelector<HTMLButtonElement>("[data-reader-keep]")!
  const status = panel.querySelector<HTMLElement>("[data-reader-feedback]")!
  function sync() {
    enabled.checked = readReader().enabled
  }
  function notify(message: string) {
    sync()
    status.textContent = message
    document.dispatchEvent(new CustomEvent("readerchange", { detail: {} }))
  }
  sync()
  enabled.addEventListener(
    "change",
    () => {
      const ok = editReader((state) => {
        state.enabled = enabled.checked
      })
      notify(
        ok
          ? enabled.checked
            ? "Reading memory is on."
            : "Paused. Existing reading data is kept."
          : "Could not change this setting.",
      )
    },
    { signal },
  )
  function close() {
    ask.hidden = true
    clear.hidden = false
    clear.focus()
  }
  clear.addEventListener(
    "click",
    () => {
      clear.hidden = true
      ask.hidden = false
      cancel.focus()
    },
    { signal },
  )
  cancel.addEventListener("click", close, { signal })
  confirm.addEventListener(
    "click",
    () => {
      const ok = editReader((state) => {
        const clean = emptyReader()
        state.progress = clean.progress
        state.seen = clean.seen
      })
      close()
      notify(
        ok
          ? "Reading data cleared. Your bookmarks and offline copies are unchanged."
          : "Could not clear reading data.",
      )
    },
    { signal },
  )
  document.addEventListener("readerimport", () => notify(""), { signal })
  window.addEventListener(
    "storage",
    (e) => {
      if (e.key === readerKey || e.key === null) notify("")
    },
    { signal },
  )
}

let active: AbortController | undefined
document.addEventListener("nav", () => {
  active?.abort()
  const lifetime = new AbortController()
  active = lifetime
  const { signal } = lifetime
  window.addCleanup(() => lifetime.abort())
  const slot = document.getElementById("reader-resume")
  const article = document.querySelector<HTMLElement>("main.center > article")
  const slug = slot?.dataset.readerSlug
  if (slot && article && slug) {
    mountArticleUpdates(slot, slug, signal)
    mountProgress(slot, article, slug, signal)
  }
  const panel = document.getElementById("reader-settings")
  if (!panel) return
  panel.hidden = false
  settings(panel, signal)
  const transfer = panel.querySelector<HTMLElement>("[data-reader-transfer]")!
  void fetchData
    .then((index) => {
      if (signal.aborted) return
      mountUpdates(index, signal)
      mountTransfer(transfer, index, signal)
    })
    .catch(() => {
      if (!signal.aborted)
        transfer.textContent = "Could not load the index. Reload to transfer your Garden."
    })
})
