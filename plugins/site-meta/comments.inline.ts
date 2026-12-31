document.addEventListener("nav", () => {
  // Quartz swaps the body and head but leaves the original <html> in place.
  const lang = document.head.querySelector<HTMLMetaElement>('meta[name="language"]')?.content
  if (lang) document.documentElement.lang = lang

  const box = document.querySelector<HTMLElement>("#comment-box.giscus")
  if (!box || box.querySelector("script, iframe")) return

  const script = document.createElement("script")
  script.src = "https://giscus.app/client.js"
  script.async = true
  script.crossOrigin = "anonymous"
  script.dataset.loading = "lazy"
  script.dataset.emitMetadata = "0"
  for (const key of [
    "repo",
    "repoId",
    "category",
    "categoryId",
    "mapping",
    "term",
    "strict",
    "reactionsEnabled",
    "inputPosition",
    "lang",
  ]) {
    const value = box.dataset[key]
    if (value !== undefined) script.dataset[key] = value
  }

  const applyTheme = (mode: string | null) => {
    const theme = mode === "dark" ? box.dataset.darkTheme : box.dataset.lightTheme
    script.dataset.theme = `${box.dataset.themeUrl}/${theme}.css`
    box
      .querySelector<HTMLIFrameElement>("iframe.giscus-frame")
      ?.contentWindow?.postMessage(
        { giscus: { setConfig: { theme: script.dataset.theme } } },
        "https://giscus.app",
      )
  }
  applyTheme(document.documentElement.getAttribute("saved-theme"))
  const onTheme = (event: CustomEventMap["themechange"]) => applyTheme(event.detail.theme)
  document.addEventListener("themechange", onTheme)
  box.appendChild(script)
  window.addCleanup(() => {
    document.removeEventListener("themechange", onTheme)
    box.replaceChildren()
  })
})
