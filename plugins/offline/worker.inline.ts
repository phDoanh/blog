import { gardenWorker, type Command, type GardenBuild } from "./worker"

// Quartz compiles the browser and worker entries under the same DOM tsconfig.
// Describe just the worker APIs used here without adding global webworker types.
interface Lifetime {
  waitUntil(task: Promise<unknown>): void
}
interface GardenScope {
  registration: ServiceWorkerRegistration
  skipWaiting(): Promise<void>
  clients: { claim(): Promise<void> }
  addEventListener(name: "install" | "activate", listener: (event: Lifetime) => void): void
  addEventListener(
    name: "message",
    listener: (
      event: Lifetime & {
        source: { url?: string } | null
        ports: readonly MessagePort[]
        data: Command
      },
    ) => void,
  ): void
  addEventListener(
    name: "fetch",
    listener: (event: { request: Request; respondWith(response: Promise<Response>): void }) => void,
  ): void
}

declare const gardenBuild: GardenBuild
const sw = self as unknown as GardenScope
const scope = sw.registration.scope
const worker = gardenWorker(
  scope,
  gardenBuild,
  (name) => caches.open(name),
  (url, init) => fetch(url, init),
)

sw.addEventListener("install", (event) => {
  event.waitUntil(worker.install().then(() => sw.skipWaiting()))
})
sw.addEventListener("activate", (event) => {
  event.waitUntil(sw.clients.claim())
})
sw.addEventListener("message", (event) => {
  const port = event.ports[0]
  if (!port || !event.source?.url?.startsWith(scope) || !event.data) return
  const { id, url } = event.data
  event.waitUntil(
    worker
      .message(event.data)
      .catch(() => ({ success: false, available: false, id, url, version: 5 }))
      .then((reply) => port.postMessage(reply)),
  )
})
sw.addEventListener("fetch", (event) => {
  const response = worker.intercept(event.request)
  if (response) event.respondWith(response)
})
