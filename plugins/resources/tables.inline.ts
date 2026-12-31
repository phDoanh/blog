interface Grid {
  on(event: "tableBuilt", listener: () => void): void
  destroy(): void
}

type Tabulator = new (host: HTMLElement, options: Record<string, unknown>) => Grid

declare global {
  interface Window {
    Tabulator?: Tabulator
  }
}

const assets = new Map<string, Promise<void>>()

function loadAsset(name: string) {
  const url = new URL(name, window.quartzStaticUrl).href
  const pending = assets.get(url)
  if (pending) return pending

  const ready = new Promise<void>((resolve, reject) => {
    const tag = name.endsWith(".css")
      ? document.createElement("link")
      : document.createElement("script")
    if (tag instanceof HTMLLinkElement) {
      tag.rel = "stylesheet"
      tag.href = url
    } else {
      tag.src = url
    }
    tag.dataset.persist = ""
    tag.onload = () => resolve()
    tag.onerror = () => {
      assets.delete(url)
      tag.remove()
      reject(new Error("Unable to load " + name))
    }
    document.head.append(tag)
  })
  assets.set(url, ready)
  return ready
}

// The catalog is authored in a different order from its responsive layout.
// Preserve the original field numbers even when columns move or collapse.
const catalogColumns = [
  { index: 0, minWidth: 130, responsive: 0 },
  { index: 2, width: 85, responsive: 0, list: true },
  { index: 1, minWidth: 250, responsive: 1 },
  { index: 4, minWidth: 130, responsive: 1, list: true },
  { index: 6, width: 85, responsive: 1, list: true, hozAlign: "center" },
  { index: 3, minWidth: 110, responsive: 3 },
  { index: 5, minWidth: 140, responsive: 3 },
  { index: 7, minWidth: 100, responsive: 2, list: true },
  { index: 8, width: 100, responsive: 4, list: true },
  { index: 9, width: 110, responsive: 4 },
]

// Tabulator's built-in collapse control is a click-only div. Rows are
// regenerated on filtering and pagination, so label the control per row.
function labelCollapse(row: { getElement(): HTMLElement; getData(): { col0: string } }) {
  const toggle = row
    .getElement()
    .querySelector<HTMLElement>(".tabulator-responsive-collapse-toggle")
  if (!toggle) return
  toggle.setAttribute("role", "button")
  toggle.tabIndex = 0
  toggle.setAttribute("aria-label", "Details for " + row.getData().col0)
  const sync = () => toggle.setAttribute("aria-expanded", String(toggle.classList.contains("open")))
  sync()
  toggle.addEventListener("click", () => queueMicrotask(sync), { capture: true })
  toggle.onkeydown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      toggle.click()
    }
  }
}

function optionsFor(table: HTMLTableElement) {
  const headers = Array.from(table.tHead?.rows[0]?.cells ?? [])
  const rows = Array.from(table.tBodies).flatMap((body) => Array.from(body.rows))
  if (!headers.length || !rows.length || rows.some((row) => row.cells.length !== headers.length))
    return

  const catalog = table.dataset.tabulator === "tabulator-resources-hub"
  if (catalog && headers.length !== catalogColumns.length) return

  // Sort and filter the visible text, not URLs or HTML tags. Clone the
  // original cell contents for display, including links and their attributes.
  const data = rows.map((row, id) => {
    const values: Record<string, string | number> = { id }
    headers.forEach((_, index) => {
      values["col" + index] = row.cells[index].textContent.trim()
    })
    return values
  })
  const specs = catalog ? catalogColumns : headers.map((_, index) => ({ index, list: false }))
  const columns = specs.map(({ index, list, ...layout }) => {
    const label = headers[index].textContent.trim()
    const title = document.createElement("span")
    title.textContent = label
    const choices =
      index === 4
        ? { values: ["Beginner", "Intermediate", "Advanced", "Expert"] }
        : { valuesLookup: true }
    return {
      ...layout,
      title: title.innerHTML,
      field: "col" + index,
      headerFilter: list ? "list" : "input",
      headerFilterParams: {
        elementAttributes: { "aria-label": "Filter " + label },
        ...(list && { clearable: true, ...choices }),
      },
      headerFilterFunc: "like",
      formatter(cell: { getData(): { id: number } }) {
        const span = document.createElement("span")
        for (const child of rows[cell.getData().id].cells[index].childNodes) {
          span.append(child.cloneNode(true))
        }
        return span
      },
    }
  })

  return {
    data,
    columns,
    layout: "fitColumns",
    height: catalog ? "500px" : "400px",
    movableColumns: !catalog,
    columnDefaults: { minWidth: catalog ? 30 : 100 },
    initialSort: [{ column: "col0", dir: "asc" }],
    pagination: true,
    paginationSize: 25,
    paginationSizeSelector: [10, 25, 50],
    responsiveLayout: "collapse",
    responsiveLayoutCollapseStartOpen: false,
    rowHeader: {
      formatter: "responsiveCollapse",
      width: 30,
      minWidth: 30,
      hozAlign: "center",
      resizable: false,
      headerSort: false,
    },
    rowFormatter: labelCollapse,
  }
}

function mount(table: HTMLTableElement, Tabulator: Tabulator, signal: AbortSignal) {
  const options = optionsFor(table)
  if (!options) return
  const host = document.createElement("div")
  host.className = "tabulator-container"
  host.style.visibility = "hidden"
  table.after(host)
  try {
    const grid = new Tabulator(host, options)
    // Tabulator builds asynchronously, even for local data. A navigation
    // between construction and tableBuilt must not hide the next page's table.
    let built = false
    grid.on("tableBuilt", () => {
      if (signal.aborted || !host.isConnected || !host.querySelector(".tabulator-row")) {
        grid.destroy()
        host.remove()
        return
      }
      built = true
      host.style.removeProperty("visibility")
      table.hidden = true
    })
    signal.addEventListener("abort", () => {
      if (built) {
        table.hidden = false
        grid.destroy()
      }
      host.remove()
    })
  } catch {
    host.remove()
  }
}

let currentPage: AbortController | undefined
document.addEventListener("nav", async () => {
  currentPage?.abort()
  const tables = document.querySelectorAll<HTMLTableElement>("article table[data-tabulator]")
  if (!tables.length) return
  const page = new AbortController()
  currentPage = page
  window.addCleanup(() => {
    page.abort()
    if (currentPage === page) currentPage = undefined
  })
  try {
    await Promise.all([
      loadAsset("tabulator.min.css"),
      loadAsset("tabulator-quartz.css"),
      loadAsset("tabulator.min.js"),
    ])
  } catch {
    // Native markup was never hidden. Retry failed assets on a later visit.
    return
  }
  if (page.signal.aborted || !window.Tabulator) return
  for (const table of tables) {
    if (table.isConnected) mount(table, window.Tabulator, page.signal)
  }
})

export {}
