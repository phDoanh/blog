import assert from "node:assert/strict"
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs"
import { basename, join } from "node:path"
import { pathToFileURL } from "node:url"

// Use a new temporary directory, never the editorial submodule:
// probe=$(mktemp -d)
// node tests/foundation/publication.mjs prepare "$probe/content"
// CI=true node quartz/bootstrap-cli.mjs build -d "$probe/content" -o "$probe/public"
// node tests/foundation/publication.mjs verify "$probe/public"
const published = [
  ["index", "true", "PublicBoolean"],
  ["quoted", '"true"', "PublicQuoted"],
]
const withheld = [
  ["probe-withheld", "false", "HiddenFalse"],
  ["probe-unflagged", null, "HiddenMissing"],
  ["probe-string", '"false"', "HiddenString"],
  ["probe-case", '"TRUE"', "HiddenCase"],
  ["probe-number", "1", "HiddenNumber"],
  ["templates/probe-ignored", "true", "HiddenIgnored"],
]
const assets = new Map([
  ["public-attachment.txt", Buffer.from("PublishedAttachment")],
  ...["admin/index.htm", "admin/config.yml"].map((path) => [
    path,
    readFileSync(new URL(`../site/fixtures/${path}`, import.meta.url)),
  ]),
])

export function prepare(content) {
  mkdirSync(content)
  mkdirSync(join(content, "admin"))
  mkdirSync(join(content, "templates"))
  const write = (name, data) => writeFileSync(join(content, name), data, { flag: "wx" })
  for (const [name, data] of assets) write(name, data)
  // Both attachments are outside ignorePatterns. Only the first has a published referrer.
  write("probe-attachment.txt", "HiddenAttachment")
  write("admin/probe-extra.txt", "HiddenExtra")
  const links = {
    index: "[Download](public-attachment.txt)",
    "probe-withheld": "[Download](probe-attachment.txt)",
  }
  for (const [slug, flag, marker] of [...published, ...withheld]) {
    const field = flag === null ? "" : `publish: ${flag}\n`
    write(
      `${slug}.md`,
      `---\ntitle: ${marker}Title\n${field}---\n\n${marker}Body\n\n${links[slug] ?? ""}\n`,
    )
  }
}

export function verify(output) {
  // Check filenames, route references, titles and bodies, including renamed binary assets.
  const forbidden = new RegExp(
    [
      ...withheld.flatMap(([slug, , marker]) => [basename(slug), marker]),
      "probe-attachment",
      "probe-extra",
      "HiddenAttachment",
      "HiddenExtra",
    ].join("|"),
    "i",
  )
  const read = (name) => readFileSync(join(output, name))
  for (const name of readdirSync(output, { recursive: true })) {
    assert.doesNotMatch(name, forbidden, `Withheld path: ${name}`)
    const stat = lstatSync(join(output, name))
    if (stat.isDirectory()) continue
    assert.ok(stat.isFile(), `Unexpected output type: ${name}`)
    assert.doesNotMatch(read(name).toString("latin1"), forbidden, `Withheld data: ${name}`)
  }
  for (const [name, expected] of assets) assert.deepEqual(read(name), expected, name)
  const index = JSON.parse(read("static/contentIndex.json"))
  // No tags or subfolders on the two public notes: no other index entries expected.
  assert.deepEqual(Object.keys(index).sort(), ["index", "quoted"], "static/contentIndex.json")
  for (const [slug, , marker] of published) {
    const body = `${marker}Body`
    assert.ok(read(`${slug}.html`).includes(body), `${slug}.html: missing ${body}`)
    assert.ok(index[slug]?.content?.includes(body), `static/contentIndex.json: missing ${body}`)
  }
  const base = "https://phdoanh.github.io/blog/"
  const urls = [base, `${base}quoted`]
  const extract = (name, pattern) =>
    Array.from(read(name).toString().matchAll(pattern), (match) => match[1]).sort()
  assert.deepEqual(extract("index.xml", /<guid>([^<]*)<\/guid>/g), urls, "index.xml")
  assert.deepEqual(extract("sitemap.xml", /<loc>([^<]*)<\/loc>/g), urls, "sitemap.xml")
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , operation, directory] = process.argv
  if (operation === "prepare" && directory) prepare(directory)
  else if (operation === "verify" && directory) verify(directory)
  else throw new Error("Usage: node tests/foundation/publication.mjs prepare|verify DIRECTORY")
  console.log(`Publication probe ${operation} passed: ${directory}`)
}
