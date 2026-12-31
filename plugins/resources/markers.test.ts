import assert from "node:assert/strict"
import test from "node:test"
import { fromHtml } from "hast-util-from-html"
import { toHtml } from "hast-util-to-html"
import { markTables } from "./markers"

function transform(content: string) {
  const tree = fromHtml(content, { fragment: true })
  markTables(tree)
  return toHtml(tree)
}

test("individual resource markers survive v5 wrappers and leave the next table alone", () => {
  const result = transform(`<!-- tabulator -->
<div class="el-table"><table id="first"></table></div>
<!-- tabulator-resources-hub -->
<div class="el-table"><div class="table-container"><table></table></div></div>
<table></table>`)
  assert.equal(
    result.trim(),
    `<div class="el-table"><table id="first" data-tabulator="tabulator"></table></div>

<div class="el-table"><div class="table-container"><table data-tabulator="tabulator-resources-hub"></table></div></div>
<table></table>`,
  )
})

test("a direct sibling works inside a block; prose, other elements and unknown markers interrupt", () => {
  assert.equal(
    transform("<blockquote><!--tabulator--><table></table></blockquote>"),
    '<blockquote><table data-tabulator="tabulator"></table></blockquote>',
  )
  for (const prefix of [
    "<!--tabulator-->text",
    "<!--tabulator--><h2>Section</h2>",
    "<!--tabulator--><!--another marker-->",
    "<!--tabulator-not-known-->",
    "<!--tabulator--><section><table></table></section>",
    "<!--tabulator--><div class=el-table><p>Not a table</p><table></table></div>",
    "",
  ]) {
    assert.doesNotMatch(transform(prefix + "<table></table>"), /data-tabulator/)
  }
})
