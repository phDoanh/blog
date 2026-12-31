const actions = {
  save: "CACHE_PAGE",
  refresh: "CACHE_PAGE",
  remove: "REMOVE_PAGE",
  status: "STATUS_PAGE",
}
const latest = new Map<string, string>()

function root() {
  const prefix = document.querySelector<HTMLMetaElement>('meta[name="blog-root"]')?.content
  const base = new URL(prefix ?? (document.body.dataset.basepath ?? "") + "/", location.origin)
  if (base.origin !== location.origin || !base.pathname.endsWith("/"))
    throw new Error("Invalid site root")
  return base
}

export async function register() {
  const scope = root()
  await navigator.serviceWorker.register(new URL("sw.js", scope), { scope: scope.href })
}

// STATUS_PAGE can still certify an older copy after an unsuccessful refresh.
export function accepted(receipt: { available: boolean; success: boolean }, fresh: boolean) {
  return receipt.available === true && (!fresh || receipt.success === true)
}

function exchange(
  worker: ServiceWorker,
  type: string,
  url: string,
  id: string,
  at: number,
  fresh = false,
) {
  return new Promise<boolean>((resolve) => {
    const channel = new MessageChannel()
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      channel.port1.close()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), type === "GARDEN_VERSION" ? 1000 : 8000)
    channel.port1.onmessage = ({ data }) => {
      const match = data?.id === id && data.url === url && data.version === 5
      finish(match && (type === "GARDEN_VERSION" ? data.success === true : accepted(data, fresh)))
    }
    channel.port1.onmessageerror = () => finish(false)
    try {
      worker.postMessage({ type, url, id, at }, [channel.port2])
    } catch {
      finish(false)
    }
  })
}

export async function offline(action: keyof typeof actions, slug: string): Promise<boolean> {
  const at = performance.timeOrigin + performance.now()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    if (!navigator.serviceWorker) return false
    const scope = root()
    const url = new URL(slug, scope)
    if (!url.href.startsWith(scope.href) || url.search || url.hash) return false
    const id = crypto.randomUUID()
    if (action !== "status") latest.set(slug, id)
    const current = () => action === "status" || latest.get(slug) === id
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 3500)
      }),
    ])
    const worker = registration?.active
    if (
      !worker ||
      registration.scope !== scope.href ||
      worker.scriptURL !== new URL("sw.js", scope).href
    )
      return false
    // A v4 controller on this same URL understands CACHE_PAGE and REMOVE_PAGE
    // but writes to the rollback cache. Never send it a mutation.
    if (action !== "status" && !(await exchange(worker, "GARDEN_VERSION", url.pathname, id, at)))
      return false
    if (!current()) return false
    const available = await exchange(
      worker,
      actions[action],
      url.pathname,
      id,
      at,
      action === "refresh",
    )
    return current() && action !== "remove" && available
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export function refreshCopy(slug: string) {
  return offline("refresh", slug)
}
