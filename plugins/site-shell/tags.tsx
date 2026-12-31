import {
  cloneElement,
  isValidElement,
  toChildArray,
  type ComponentChildren,
  type VNode,
} from "preact"
import type { QuartzComponent, QuartzComponentProps } from "../../quartz/components/types"
import { readFrontmatterData } from "../../quartz/plugins/builtins/frontmatter"
import type { PageGenerator, QuartzTransformerPluginInstance } from "../../quartz/plugins/types"
import type { QuartzPluginData } from "../../quartz/plugins/vfile"
import { resolveRelative, type FullSlug } from "../../quartz/util/path"
import { originalLabels, visibleTags } from "./policy"

declare module "vfile" {
  interface DataMap {
    tagLabels: Record<string, string>
  }
}

export const tagSpelling: QuartzTransformerPluginInstance = {
  name: "BlogTagSpelling",
  markdownPlugins({ cfg }) {
    const settings = cfg.configuration.frontmatter
    return [
      () => (_, file) => {
        const tags = file.data.frontmatter?.tags
        if (!tags?.length) return
        const raw = readFrontmatterData(
          file.toString(),
          typeof settings === "object" ? settings : {},
        )
        file.data.tagLabels = originalLabels(raw.tags ?? raw.tag, tags)
      },
    ]
  },
  extendContentIndex({ fileData }) {
    if (fileData.tagLabels) return { tagLabels: fileData.tagLabels }
  },
}

function tagChips(current: FullSlug, page: QuartzPluginData, destinations: Set<string>) {
  const tags = visibleTags(page.slug!, page.frontmatter?.tags ?? [])
  if (!tags.length) return null
  return (
    <ul class="tags">
      {tags.map((tag) => {
        const path = `tags/${tag}`
        const target = destinations.has(path + "/index") ? path + "/index" : path
        const label = page.tagLabels?.[tag] ?? tag
        return (
          <li key={tag}>
            {destinations.has(target) ? (
              <a class="internal tag-link" href={resolveRelative(current, target as FullSlug)}>
                {label}
              </a>
            ) : (
              <span class="tag-link">{label}</span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export const TagList: QuartzComponent = ({ fileData, allFiles }) =>
  tagChips(fileData.slug!, fileData, new Set(allFiles.map((file) => file.slug!)))

// Keep native slugs and authored descriptions. Only the generated heading needs
// its mixed-case spelling restored, not the path used to find matching articles.
export function withTagTitles(generate: PageGenerator): PageGenerator {
  return async (args) => {
    const pages = await generate(args)
    const labels = new Map(
      args.content.flatMap(([, file]) => Object.entries(file.data.tagLabels ?? {})),
    )
    for (const page of pages) {
      const tag = page.slug.slice("tags/".length).replace(/\/index$/, "")
      if (labels.has(tag) && page.title === `Tag: ${tag}`) page.title = `Tag: ${labels.get(tag)}`
    }
    return pages
  }
}

type Item = VNode<{ class?: string; href?: string; children?: ComponentChildren }>

function titleDestination(node: ComponentChildren): string | undefined {
  if (!isValidElement(node)) return
  const el = node as Item
  if (el.type === "a") return el.props.href
  for (const child of toChildArray(el.props.children)) {
    const href = titleDestination(child)
    if (href) return href
  }
}

// Keep the native folder/tag grouping, counts, sort and article body. Replace
// only each listing row's tags, resolving its note from its native title link.
export function withListTags(body: QuartzComponent): QuartzComponent {
  const ListPage: QuartzComponent = (props: QuartzComponentProps) => {
    const slug = props.fileData.slug!
    const files = props.allFiles
    const destinations = new Set(files.map((file) => file.slug!))
    const rows = new Map(
      files
        .filter((file) => file.filePath && file.slug)
        .map((file) => [resolveRelative(slug, file.slug!) as string, file]),
    )
    const labels = new Map(files.flatMap((file) => Object.entries(file.tagLabels ?? {})))
    function visit(child: ComponentChildren): ComponentChildren {
      if (!isValidElement(child)) return child
      const el = child as Item
      if (el.type === "article" || el.type === "p") return el
      const children = toChildArray(el.props.children)
      if (el.props.class === "section") {
        const page = rows.get(titleDestination(el) ?? "")
        if (!page) return el
        return cloneElement(
          el,
          {},
          children.map((item) =>
            isValidElement(item) && (item as Item).props.class === "tags"
              ? tagChips(slug, page, destinations)
              : item,
          ),
        )
      }
      if (el.type === "a" && el.props.class === "internal tag-link") {
        const key = String(el.props.children)
        return cloneElement(el, {}, labels.get(key) ?? key)
      }
      return cloneElement(el, {}, children.map(visit))
    }
    if (slug !== "tags/index") return visit(body(props))
    // Let the native directory count and group only the public tags, without
    // changing the source data used for Explorer or direct tag-page routes.
    const allFiles = files.map((file) => {
      const frontmatter = file.frontmatter
      if (!frontmatter?.tags?.includes("explorable")) return file
      return {
        ...file,
        frontmatter: {
          ...frontmatter,
          tags: frontmatter.tags.filter((tag) => tag !== "explorable"),
        },
      }
    })
    return visit(body({ ...props, allFiles }))
  }
  return Object.assign(ListPage, body)
}
