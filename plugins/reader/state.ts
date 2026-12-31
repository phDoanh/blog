export const readerKey = "quartz-reader-v1"
export interface Progress {
  heading: string
  fraction: number
  updatedAt: number
}
export interface ReaderState {
  version: 1
  enabled: boolean
  progress: Record<string, Progress>
  seen: Record<string, string>
}
type Store = Pick<Storage, "getItem" | "setItem">

export function emptyReader(): ReaderState {
  return { version: 1, enabled: true, progress: Object.create(null), seen: Object.create(null) }
}

function valid(ok: unknown): asserts ok {
  if (!ok) throw Error("Invalid or unsupported reader data")
}
function record(v: unknown): asserts v is Record<string, unknown> {
  valid(v && typeof v === "object" && !Array.isArray(v))
}
export function checkSlug(slug: string) {
  valid(
    slug.length <= 1024 &&
      !/[\\:#?\u0000-\u001f]/u.test(slug) &&
      slug.split("/").every((p) => p && p !== "." && p !== ".." && p !== "__proto__"),
  )
}

// The same boundary is used for the local store and the portable file.
// Construct new records rather than retaining arbitrary imported properties.
export function parseReader(raw: unknown): ReaderState {
  record(raw)
  valid(raw.version === 1 && typeof raw.enabled === "boolean")
  record(raw.progress)
  record(raw.seen)
  const state = emptyReader()
  state.enabled = raw.enabled
  for (const [slug, entry] of Object.entries(raw.progress)) {
    checkSlug(slug)
    record(entry)
    const { heading, fraction, updatedAt } = entry
    valid(typeof heading === "string" && heading.length <= 512)
    valid(typeof fraction === "number" && fraction >= 0 && fraction <= 1)
    valid(typeof updatedAt === "number" && Number.isSafeInteger(updatedAt) && updatedAt >= 0)
    state.progress[slug] = { heading, fraction, updatedAt }
  }
  for (const [slug, revision] of Object.entries(raw.seen)) {
    checkSlug(slug)
    valid(typeof revision === "string" && /^[a-f0-9]{16,64}$/.test(revision))
    state.seen[slug] = revision
  }
  return state
}

function read(store: Pick<Store, "getItem">): ReaderState {
  const raw = store.getItem(readerKey)
  return raw === null ? emptyReader() : parseReader(JSON.parse(raw))
}

export function readReader(store?: Pick<Store, "getItem">): ReaderState {
  try {
    return read(store ?? localStorage)
  } catch {
    return { ...emptyReader(), enabled: false }
  }
}

export function editReader(mutator: (state: ReaderState) => void, store?: Store): boolean {
  try {
    const db = store ?? localStorage
    const current = read(db)
    mutator(current)
    db.setItem(readerKey, JSON.stringify(parseReader(current)))
    return true
  } catch {
    // Never replace an unknown future schema or corrupt store with defaults.
    return false
  }
}
