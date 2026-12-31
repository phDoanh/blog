import { bookmarkKey, legacySlug, readBookmarks } from "../garden/bookmarks"
import { checkSlug, emptyReader, parseReader, readerKey } from "./state"

type Profile = Pick<Storage, "getItem" | "setItem" | "removeItem">
type Index = Record<string, { filePath?: string }>

const format = "quartz-garden"
export class TransferError extends Error {}

export function checkFileSize(bytes: number) {
  if (bytes > 5 * 1024 * 1024) throw new TransferError("Garden files must be 5 MiB or smaller.")
}

function readProfile(storage: Profile) {
  const bookmarks = readBookmarks(storage)
  const raw = storage.getItem(readerKey)
  const reader = raw === null ? emptyReader() : parseReader(JSON.parse(raw))
  return { bookmarks, reader, raw }
}

export function exportGarden(storage: Profile): string {
  const { bookmarks, reader } = readProfile(storage)
  for (const key of bookmarks) checkSlug(key)
  const text = JSON.stringify({ format, version: 1, bookmarks, reader })
  checkFileSize(new Blob([text]).size)
  return text
}

function parseFile(text: string) {
  checkFileSize(new Blob([text]).size)
  const raw = JSON.parse(text)
  if (raw?.format !== format || raw.version !== 1 || !Array.isArray(raw.bookmarks))
    throw new TransferError("Invalid or unsupported Garden file. Choose a version 1 Garden export.")
  const bookmarks: string[] = raw.bookmarks
  for (const key of bookmarks) {
    if (typeof key !== "string") throw Error("Invalid bookmark")
    checkSlug(key)
  }
  return { bookmarks, reader: parseReader(raw.reader) }
}

export function previewGarden(storage: Profile, index: Index, text: string) {
  const incoming = parseFile(text)
  const routes = new Map<string, string>()
  for (const [slug, page] of Object.entries(index)) {
    if (page.filePath) routes.set(legacySlug(page.filePath).toLowerCase(), slug)
    routes.set(slug.toLowerCase(), slug)
  }
  const unmatched = new Set<string>()
  const identity = (key: string) => routes.get(key.toLowerCase()) ?? key
  function resolve(key: string) {
    const known = routes.get(key.toLowerCase())
    if (!known) unmatched.add(key)
    return known ?? key
  }

  const previous = storage.getItem(bookmarkKey)
  const { bookmarks, raw, reader } = readProfile(storage)
  if (raw === null) reader.enabled = incoming.reader.enabled
  let conflicts = Number(reader.enabled !== incoming.reader.enabled)
  let duplicates = 0

  // Compare known v4/v5 aliases, but keep original bookmark spellings. Never
  // conflate two differently cased missing notes just because neither resolves.
  const existing = new Set(bookmarks.map(identity))
  const originalCount = bookmarks.length
  for (const key of incoming.bookmarks) {
    const id = resolve(key)
    if (existing.has(id)) duplicates++
    else {
      existing.add(id)
      bookmarks.push(key)
    }
  }
  const added = bookmarks.length - originalCount

  function combine<T>(local: Record<string, T>, imported: Record<string, T>) {
    const values = new Map(Object.entries(local).map(([key, entry]) => [identity(key), entry]))
    let count = 0
    for (const [key, entry] of Object.entries(imported)) {
      const id = resolve(key)
      if (!values.has(id)) {
        values.set(id, entry)
        local[id] = entry
        count++
      } else if (JSON.stringify(values.get(id)) === JSON.stringify(entry)) duplicates++
      else conflicts++
    }
    return count
  }
  const progress = combine(reader.progress, incoming.reader.progress)
  const revisions = combine(reader.seen, incoming.reader.seen)
  const nextBookmarks = added ? JSON.stringify(bookmarks) : previous
  const nextReader =
    progress || revisions || raw === null ? JSON.stringify(parseReader(reader)) : raw

  function checkSnapshot(expected: string | null) {
    if (storage.getItem(bookmarkKey) !== expected || storage.getItem(readerKey) !== raw)
      throw new TransferError(
        "Your Garden changed. Choose the file again to review a fresh preview.",
      )
  }

  return {
    bookmarks: added,
    progress,
    revisions,
    conflicts,
    duplicates,
    unmatched: unmatched.size,
    enabled: reader.enabled,
    keepSetting: raw !== null,
    merge() {
      checkSnapshot(previous)
      if (added) storage.setItem(bookmarkKey, nextBookmarks!)
      if (nextReader === raw) return
      try {
        checkSnapshot(nextBookmarks)
        storage.setItem(readerKey, nextReader)
      } catch (error) {
        // localStorage is atomic per key only. Undo our addition, but don't
        // roll back a concurrent edit in a browser without Web Locks.
        if (added && storage.getItem(bookmarkKey) === nextBookmarks) {
          if (previous === null) storage.removeItem(bookmarkKey)
          else storage.setItem(bookmarkKey, previous)
        }
        throw error
      }
    },
  }
}
