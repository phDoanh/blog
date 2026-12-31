import { bookmarkKey } from "../garden/bookmarks"
import { checkFileSize, exportGarden, previewGarden, TransferError } from "./portable"
import { readerKey } from "./state"

const offlineNote = "Offline files are not transferred. Download missing copies in Your Garden."
type Plan = ReturnType<typeof previewGarden>

function summary(plan: Plan) {
  const setting = plan.enabled ? "on" : "off"
  const origin = plan.keepSetting ? "keep local" : "from file"
  return [
    `New saves: ${plan.bookmarks}. New reading positions: ${plan.progress}. New revision markers: ${plan.revisions}.`,
    `Duplicates: ${plan.duplicates}. Conflicts: ${plan.conflicts} (keep existing). Unmatched notes kept: ${plan.unmatched}.`,
    `Reading progress: ${setting} (${origin}).`,
    offlineNote,
  ].join(" ")
}

function downloadFile() {
  const data = new Blob([exportGarden(localStorage)], { type: "application/json" })
  const link = document.createElement("a")
  link.href = URL.createObjectURL(data)
  link.download = "quartz-garden-v1.json"
  link.dataset.routerIgnore = ""
  try {
    link.click()
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
}

function button(label: string) {
  const control = document.createElement("button")
  control.type = "button"
  control.textContent = label
  return control
}

export function mountTransfer(
  slot: HTMLElement,
  index: Record<string, { filePath?: string }>,
  signal: AbortSignal,
): void {
  const info = document.createElement("p")
  info.textContent =
    "Keep your JSON file private. It includes saves, reading progress, revision markers and your progress setting, not offline files."
  const download = button("Export Garden")
  download.dataset.readerExport = ""
  const label = document.createElement("label")
  label.textContent = "Import Garden "
  const file = document.createElement("input")
  file.type = "file"
  file.accept = ".json,application/json"
  file.dataset.readerImport = ""
  label.append(file)
  const preview = document.createElement("p")
  preview.dataset.readerPreview = ""
  preview.setAttribute("role", "status")
  const merge = button("Confirm merge")
  merge.dataset.readerMerge = ""
  const cancel = button("Cancel")
  cancel.dataset.readerCancel = ""
  const actions = document.createElement("div")
  slot.replaceChildren(info, download, label, preview, actions)

  let plan: Plan | undefined
  let selection = 0
  function reset(message: string) {
    plan = undefined
    actions.replaceChildren()
    file.value = ""
    file.disabled = download.disabled = false
    preview.textContent = message
  }

  download.addEventListener(
    "click",
    () => {
      try {
        downloadFile()
        preview.textContent = "Garden export prepared. " + offlineNote
      } catch (error) {
        reset(
          error instanceof TransferError
            ? error.message
            : "Could not export this Garden. Check local storage.",
        )
      }
    },
    { signal },
  )

  file.addEventListener(
    "change",
    async () => {
      const id = ++selection
      const selected = file.files?.[0]
      if (!selected) return reset("")
      download.disabled = true
      plan = undefined
      actions.replaceChildren()
      preview.textContent = "Reading Garden file…"
      try {
        checkFileSize(selected.size)
        const bytes = await selected.arrayBuffer()
        if (signal.aborted || id !== selection) return
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
        plan = previewGarden(localStorage, index, text)
        preview.textContent = summary(plan)
        actions.append(merge, cancel)
      } catch (error) {
        if (signal.aborted || id !== selection) return
        reset(
          error instanceof TransferError
            ? error.message
            : "Could not preview this Garden. Check the file and local storage.",
        )
      }
    },
    { signal },
  )

  cancel.addEventListener(
    "click",
    () => {
      reset("Import cancelled. Nothing changed.")
      file.focus()
    },
    { signal },
  )

  merge.addEventListener(
    "click",
    async () => {
      if (!plan) return
      const pending = plan
      plan = undefined
      file.disabled = true
      actions.replaceChildren()
      preview.textContent = "Merging…"
      const commit = () => {
        if (signal.aborted) return
        pending.merge()
        reset("Garden merged. " + offlineNote)
        document.dispatchEvent(new CustomEvent("readerimport", { detail: {} }))
      }
      try {
        if (navigator.locks) {
          await navigator.locks.request(bookmarkKey, { signal }, () =>
            navigator.locks.request(readerKey, { signal }, commit),
          )
        } else commit()
      } catch (error) {
        if (!signal.aborted)
          reset(
            error instanceof TransferError
              ? error.message
              : "Could not finish merging. Check your local storage and Garden before retrying.",
          )
      }
    },
    { signal },
  )
}
