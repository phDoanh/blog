import { HeadingSlugger } from "@quartz-community/utils"
import type { Element, Root } from "hast"
import { visit } from "unist-util-visit"
import type { QuartzEmitterPluginInstance } from "../../quartz/plugins/types"
import type { ProcessedContent } from "../../quartz/plugins/vfile"

// v5 slugs the written heading; v4 slugged rendered text (including smart
// punctuation and arrow substitutions). Keep v5 TOC links and ids intact.
export function legacyHeadings(tree: Root) {
  const used = new Set<string>()
  const headings: Element[] = []
  visit(tree, "element", (node) => {
    if (typeof node.properties.id === "string") used.add(node.properties.id)
    if (/^h[1-6]$/.test(node.tagName)) headings.push(node)
  })
  const slugger = new HeadingSlugger()
  for (const heading of headings) {
    let text = ""
    visit(heading, "text", (node) => {
      text += node.value
    })
    const id = slugger.slug(text)
    if (!id || used.has(id)) continue
    used.add(id)
    heading.children.unshift({
      type: "element",
      tagName: "span",
      properties: { id, className: ["heading-alias"] },
      children: [],
    })
  }
}

// The pinned OG emitter accepts excludeRoot, but does not consult it when
// choosing a URL or generating images. Use its own static-image fallback on
// home and generate images only for the source files its head links to.
export function excludeRootImage(og: QuartzEmitterPluginInstance) {
  const { emit, partialEmit, externalResources } = og
  const targets = (content: ProcessedContent[]) =>
    content.filter(([, { data }]) => data.slug !== "index" && data.filePath !== undefined)
  og.emit = (ctx, content, resources) => emit(ctx, targets(content), resources)
  if (partialEmit) {
    og.partialEmit = (ctx, content, resources, changes) =>
      partialEmit(ctx, targets(content), resources, changes)
  }
  og.externalResources = (ctx) => {
    const resources = externalResources?.(ctx)
    if (!resources?.additionalHead) return resources
    return {
      ...resources,
      additionalHead: resources.additionalHead.map((entry) =>
        typeof entry === "function"
          ? (data) => entry(data.slug === "index" ? { ...data, filePath: undefined } : data)
          : entry,
      ),
    }
  }
}
