import type { Element, Root, RootContent } from "hast"
import { visit } from "unist-util-visit"

function isSpace(node: RootContent) {
  return node.type === "text" && !node.value.trim()
}

// OFM wraps tables in .el-table. Only descend through a known, single-child
// wrapper, never into the next section or past intervening article content.
function asTable(node: RootContent | undefined): Element | undefined {
  if (node?.type !== "element") return
  if (node.tagName === "table") return node
  const classes = node.properties.className
  if (node.tagName !== "div" || !Array.isArray(classes)) return
  if (!classes.includes("el-table") && !classes.includes("table-container")) return
  const content = node.children.filter((child) => !isSpace(child))
  if (content.length === 1) return asTable(content[0])
}

export function markTables(tree: Root) {
  visit(tree, "comment", (comment, index, parent) => {
    const marker = comment.value.trim()
    if (!parent || index === undefined) return
    if (marker !== "tabulator" && marker !== "tabulator-resources-hub") return

    let next = index + 1
    while (next < parent.children.length && isSpace(parent.children[next])) next++
    const table = asTable(parent.children[next])
    if (!table) return
    table.properties["data-tabulator"] = marker
    parent.children.splice(index, 1)
    return index
  })
}
