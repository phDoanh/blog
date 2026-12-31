import assert from "node:assert/strict"
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { prepare, verify } from "./publication.mjs"

test("publication probe rejects incomplete builds and leaks, even outside known outputs", (t) => {
  const root = mkdtempSync(join(tmpdir(), "publication-test-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const content = join(root, "content")
  const output = join(root, "public")
  prepare(content)
  assert.throws(() => prepare(content), { code: "EEXIST" })
  const read = (file) => readFileSync(join(content, file), "utf8")
  assert.match(read("index.md"), /^publish: true$/m)
  assert.match(read("quoted.md"), /^publish: "true"$/m)
  assert.match(read("probe-withheld.md"), /\(probe-attachment\.txt\)/)

  // These files exercise the verifier only. The integration check uses Quartz's real output.
  mkdirSync(join(output, "static"), { recursive: true })
  mkdirSync(join(output, "admin"))
  const write = (file, data) => writeFileSync(join(output, file), data)
  for (const file of ["admin/index.htm", "admin/config.yml", "public-attachment.txt"]) {
    copyFileSync(join(content, file), join(output, file))
  }
  const base = "https://phdoanh.github.io/blog/"
  write("index.html", "PublicBooleanBody")
  write("quoted.html", "PublicQuotedBody")
  const index = { index: { content: "PublicBooleanBody" }, quoted: { content: "PublicQuotedBody" } }
  write("static/contentIndex.json", JSON.stringify(index))
  write("index.xml", `<guid>${base}</guid><guid>${base}quoted</guid>`)
  write("sitemap.xml", `<loc>${base}</loc><loc>${base}quoted</loc>`)
  verify(output)

  const faults = [
    ["index.html", "PublicBooleanBody HiddenFalseBody"],
    ["quoted.html", ""],
    ["static/contentIndex.json", JSON.stringify({ ...index, other: {} })],
    ["static/contentIndex.json", JSON.stringify({ ...index, note: "probe-unflagged" })],
    ["index.xml", `<guid>${base}</guid>`],
    ["sitemap.xml", `<loc>${base}</loc>`],
    ["index.xml", `<guid>${base}</guid><guid>${base}quoted</guid>probe-ignored`],
    ["sitemap.xml", `<loc>${base}</loc><loc>${base}quoted</loc>probe-withheld`],
    ["admin/index.htm", "wrong CMS"],
    ["admin/config.yml", "wrong config"],
    ["admin/probe-extra.txt", read("admin/probe-extra.txt")],
    ["public-attachment.txt", ""],
    ["static/probe-attachment.txt", ""],
    [
      "static/renamed.bin",
      Buffer.concat([Buffer.of(0xff), Buffer.from(read("probe-attachment.txt"))]),
    ],
  ]
  for (const [file, corrupt] of faults) {
    const path = join(output, file)
    const original = existsSync(path) && readFileSync(path)
    write(file, corrupt)
    assert.throws(
      () => verify(output),
      (err) => err.message.includes(file),
      file,
    )
    if (original) write(file, original)
    else rmSync(path)
  }
  verify(output)
})
