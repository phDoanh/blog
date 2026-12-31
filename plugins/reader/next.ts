import type { QuartzPluginData } from "../../quartz/plugins/vfile"
import type { FullSlug } from "../../quartz/util/path"

type Suggestion = { slug: FullSlug; title: string; label: string; reason: string }

const copy = {
  en: {
    label: "Read next",
    background: "Background reading",
    next: "The author recommends this as the next step.",
    prerequisite: "The author recommends this as a foundation for this article.",
    series: "The next lesson in this series.",
  },
  vi: {
    label: "Đọc tiếp",
    background: "Kiến thức nền",
    next: "Tác giả gợi ý đọc bài này tiếp theo.",
    prerequisite: "Tác giả gợi ý đọc bài này để nắm kiến thức nền.",
    series: "Bài học tiếp theo trong loạt bài này.",
  },
  ja: {
    label: "次に読む",
    background: "基礎知識",
    next: "著者が次に読むことをおすすめする記事です。",
    prerequisite: "この記事の前提知識として著者がすすめる記事です。",
    series: "このシリーズの次のレッスンです。",
  },
}

const reasons = {
  en: {
    direct: "Linked from this article.",
    back: "This article refers back to what you just read.",
    topic: (tag: string) => `More on #${tag}.`,
  },
  vi: {
    direct: "Bài vừa đọc có dẫn đến bài này.",
    back: "Bài này có dẫn lại bài bạn vừa đọc.",
    topic: (tag: string) => `Đọc thêm về #${tag}.`,
  },
  ja: {
    direct: "本文で紹介した記事です。",
    back: "今読んだ記事を参照しています。",
    topic: (tag: string) => `#${tag} についてさらに読む。`,
  },
}

const priority = { next: 6, prerequisite: 5, direct: 4, back: 3, topic: 2, series: 1 }
const levels = ["beginner", "intermediate", "advanced", "expert"]
const generic = new Set([...levels, "explorable", "genai"])
const level = (tags: string[]) => levels.findIndex((name) => tags.includes(name))

function language(page: QuartzPluginData) {
  return String(page.frontmatter?.lang ?? "en")
    .toLowerCase()
    .split("-")[0]
}

const identity = (slug: string) => slug.replace(/\.(en|vi|ja)$/i, "")
const utility =
  /^(tags|admin)(\/|$)|(^|\/)index$|^(resources-hub|contribution|bookmarks|offline|404|home|root)$/

function article(page: QuartzPluginData) {
  const fm = page.frontmatter
  return (
    page.filePath?.toLowerCase().endsWith(".md") &&
    page.slug &&
    !utility.test(identity(page.slug)) &&
    !page.unlisted &&
    fm?.title &&
    String(fm.publish) === "true" &&
    String(fm.draft) !== "true" &&
    String(fm.hidden) !== "true" &&
    String(fm.unlisted) !== "true"
  )
}

function nextLesson(slug: string) {
  const match = /^(.*\/lesson-)(\d+)$/.exec(slug)
  if (match) return match[1] + String(Number(match[2]) + 1).padStart(match[2].length, "0")
}

export function suggest(
  current: QuartzPluginData,
  allFiles: QuartzPluginData[],
): Suggestion | undefined {
  const fm = current.frontmatter
  const lang = language(current)
  if (
    !article(current) ||
    !current.slug ||
    !fm ||
    (lang !== "en" && lang !== "vi" && lang !== "ja")
  )
    return
  const words = copy[lang]
  const lesson = nextLesson(current.slug)
  const self = identity(current.slug)
  const links = new Set<string>(current.links)
  const topics = new Set(fm.tags?.filter((tag) => !generic.has(tag)))
  const folder = current.slug.slice(0, current.slug.lastIndexOf("/") + 1)
  const from = level(fm.tags ?? [])
  let best: Suggestion | undefined
  let rank: number[] = []
  // Scan canonical metadata once without sorting allFiles, shared with other components.
  for (const page of allFiles) {
    const slug = page.slug
    if (!slug || !page.frontmatter) continue
    const tags = page.frontmatter.tags ?? []
    const shared = topics.size ? tags.filter((tag) => topics.has(tag)) : []
    const inbound: string[] | undefined = page.links
    let kind: keyof typeof priority
    if (slug === fm.next) kind = "next"
    else if (slug === fm.prerequisite) kind = "prerequisite"
    else if (links.has(slug)) kind = "direct"
    else if (inbound?.includes(current.slug)) kind = "back"
    else if (shared.length) kind = "topic"
    else if (slug === lesson) kind = "series"
    else continue
    if (!article(page) || language(page) !== lang || identity(slug) === self) continue

    const to = level(tags)
    const step = from < 0 || to < 0 ? undefined : to - from
    const progression = step === 1 ? 3 : step === 0 ? 2 : step === -1 ? 1 : 0
    const sibling = folder !== "" && slug.slice(0, slug.lastIndexOf("/") + 1) === folder
    const score = [priority[kind], shared.length, progression, Number(sibling)]
    const difference = score.findIndex((value, i) => value !== rank[i])
    if (best && (difference < 0 ? slug >= best.slug : score[difference] < rank[difference]))
      continue
    const background =
      kind === "prerequisite" ||
      (kind !== "next" && kind !== "series" && step !== undefined && step < 0)
    const reason =
      kind === "topic"
        ? reasons[lang].topic(shared[0])
        : kind === "back" || kind === "direct"
          ? reasons[lang][kind]
          : words[kind]
    best = {
      slug,
      title: page.frontmatter.title,
      label: background ? words.background : words.label,
      reason,
    }
    rank = score
  }
  return best
}
