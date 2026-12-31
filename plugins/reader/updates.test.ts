import assert from "node:assert/strict"
import test, { type TestContext } from "node:test"
import { bookmarkKey } from "../garden/bookmarks"
import { editReader, readReader, readerKey } from "./state"
import { mountArticleUpdates, updatedSlugs } from "./updates"

const slug = "guides/first-steps"
const legacySlug = "Guides/First-Steps"
const current = "aaaaaaaaaaaaaaaa"
const previous = "bbbbbbbbbbbbbbbb"

function article(t: TestContext) {
  const data = new Map<string, string>()
  const index = Promise.withResolvers<unknown>()
  const page = Object.assign(new EventTarget(), {
    querySelector: () => ({ dataset: { slug, legacySlug } }),
  })
  const globals = {
    document: page,
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
    fetchData: index.promise,
  }
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original)
      else Reflect.deleteProperty(globalThis, key)
    })
  }
  return {
    data,
    visit(readerRevision: string) {
      const controller = new AbortController()
      const slot = { dataset: { readerRevision } }
      mountArticleUpdates(slot, slug, controller.signal)
      return controller
    },
    change(isRemoving: boolean) {
      data.set(bookmarkKey, JSON.stringify(isRemoving ? [] : [legacySlug]))
      page.dispatchEvent(new CustomEvent("bookmarkchange", { detail: { slug, isRemoving } }))
    },
    async load() {
      index.resolve({ [slug]: { filePath: "Guides/First Steps.md", readerRevision: current } })
      await index.promise
    },
  }
}

test("planting records the page even before the index arrives, but SPA cleanup stops all later writes", async (t) => {
  const a = article(t)
  const page = a.visit(previous)
  assert.equal(a.data.has(readerKey), false)
  a.change(false)
  assert.equal(readReader().seen[slug], previous)
  page.abort()
  await a.load()
  a.change(true)
  assert.equal(readReader().seen[slug], previous)
})

test("only a current visit advances a saved tutorial, not an old offline copy or an abandoned navigation", async (t) => {
  const a = article(t)
  a.change(false)
  editReader((state) => {
    state.seen[slug] = previous
  })
  a.visit(current).abort()
  const stale = a.visit(previous)
  await a.load()
  assert.equal(readReader().seen[slug], previous)
  stale.abort()
  const live = a.visit(current)
  await a.load()
  assert.equal(readReader().seen[slug], current)
  live.abort()
  a.visit(previous)
  await a.load()
  assert.equal(readReader().seen[slug], current)
  a.change(true)
  assert.equal(readReader().seen[slug], undefined)
})

test("unsaved browsing, disabled tracking and a clear before index completion leave no history", async (t) => {
  const a = article(t)
  const unsaved = a.visit(current)
  assert.equal(a.data.has(readerKey), false)
  unsaved.abort()
  editReader((state) => {
    state.enabled = false
  })
  const disabled = a.visit(current)
  a.change(false)
  assert.equal(readReader().seen[slug], undefined)
  disabled.abort()
  editReader((state) => {
    state.enabled = true
  })
  a.visit(current)
  a.data.delete(readerKey)
  document.dispatchEvent(new CustomEvent("readerchange", { detail: {} }))
  await a.load()
  assert.equal(a.data.has(readerKey), false)
})

test("Garden flags only saved, previously read revisions until the current page is visited", async (t) => {
  const a = article(t)
  const index = { [slug]: { filePath: "Guides/First Steps.md", readerRevision: current } }
  a.change(false)
  assert.equal(updatedSlugs(index).size, 0)
  editReader((state) => {
    state.seen[slug] = previous
  })
  assert.deepEqual([...updatedSlugs(index)], [slug])
  assert.equal(updatedSlugs({ [slug]: {} }).size, 0)
  a.change(true)
  assert.equal(updatedSlugs(index).size, 0)
  a.change(false)
  editReader((state) => {
    state.enabled = false
  })
  assert.equal(updatedSlugs(index).size, 0)
  editReader((state) => {
    state.enabled = true
  })
  const stale = a.visit(previous)
  await a.load()
  assert.deepEqual([...updatedSlugs(index)], [slug])
  stale.abort()
  a.visit(current)
  await a.load()
  assert.equal(updatedSlugs(index).size, 0)
})
