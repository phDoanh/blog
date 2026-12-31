import assert from "node:assert/strict"
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { pathToFileURL } from "node:url"

// Resolve both public exports in the package's own scope, even before npm ci.
const resolve = createRequire(
  new URL("../../plugins/blog-shell/package.json", import.meta.url),
).resolve
const { default: BlogShell } = await import(pathToFileURL(resolve("@phdoanh/blog-shell")))

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "blog-shell-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const directory = join(root, "notes")
  const output = join(root, "site")
  mkdirSync(directory)
  const emit = (publishAssets = "referenced") =>
    BlogShell().emit({ argv: { directory, output }, cfg: { configuration: { publishAssets } } })
  return { directory, output, emit }
}

function addCms(directory) {
  mkdirSync(join(directory, "admin"))
  writeFileSync(join(directory, "admin/index.htm"), "<title>CMS</title>\r\n")
  writeFileSync(join(directory, "admin/config.yml"), "site_title: Nhật ký\r\n")
}

test("the package exports its Quartz emitter manifest and factory", () => {
  const pkg = JSON.parse(readFileSync(resolve("@phdoanh/blog-shell/package.json"), "utf8"))
  assert.equal(pkg.name, "@phdoanh/blog-shell")
  assert.equal(pkg.quartz.quartzVersion, "5.6.0")
  assert.equal(pkg.quartz.category, "emitter")
  assert.equal(BlogShell().name, "BlogShell")
})

test("only the reviewed CMS paths are copied, byte for byte, under referenced publishing", async (t) => {
  const { directory, output, emit } = fixture(t)
  addCms(directory)
  writeFileSync(join(directory, "admin/config.yml.bak"), "withheld")
  writeFileSync(join(directory, "attachment.txt"), "withheld")
  assert.deepEqual(await emit("all"), [])
  assert.equal(existsSync(output), false)

  const paths = ["index.htm", "config.yml"].map((file) => join("admin", file))
  assert.deepEqual(
    await emit(),
    paths.map((file) => join(output, file)),
  )
  assert.deepEqual(readdirSync(output, { recursive: true }).sort(), ["admin", ...paths].sort())
  for (const file of paths) {
    assert.deepEqual(readFileSync(join(output, file)), readFileSync(join(directory, file)))
  }
  writeFileSync(join(directory, "admin/index.htm"), "updated")
  await emit()
  assert.equal(readFileSync(join(output, "admin/index.htm"), "utf8"), "updated")
})

test("an absent pair is optional; a partial pair is not published", async (t) => {
  const { directory, output, emit } = fixture(t)
  assert.deepEqual(await emit(), [])
  mkdirSync(join(directory, "admin"))
  assert.deepEqual(await emit(), [])
  writeFileSync(join(directory, "admin/index.htm"), "entry")
  await assert.rejects(emit(), /incomplete CMS/i)
  assert.equal(existsSync(output), false)
})

for (const side of ["source", "output"]) {
  test(`refuse directories and hard links in place of ${side} files`, async (t) => {
    const { directory, output, emit } = fixture(t)
    addCms(directory)
    const root = side === "source" ? directory : output
    if (side === "output") mkdirSync(join(output, "admin"), { recursive: true })
    const path = join(root, "admin/config.yml")
    rmSync(path, { force: true })
    mkdirSync(path)
    await assert.rejects(emit(), /unsafe CMS file/i)
    rmSync(path, { recursive: true })
    const other = join(directory, "other.txt")
    writeFileSync(other, "not CMS")
    linkSync(other, path)
    await assert.rejects(emit(), /unsafe CMS file/i)
    assert.equal(readFileSync(other, "utf8"), "not CMS")
    assert.equal(existsSync(join(output, "admin/index.htm")), false)
  })

  for (const part of [".", "admin", "admin/config.yml"]) {
    test(`refuse a symlink at ${side}/${part} before copying either file`, async (t) => {
      const { directory, output, emit } = fixture(t)
      const other = directory + "-outside"
      mkdirSync(other)
      addCms(other)
      addCms(directory)
      const root = side === "source" ? directory : output
      if (side === "output") mkdirSync(join(output, "admin"), { recursive: true })
      const link = join(root, part)
      rmSync(link, { recursive: true, force: true })
      symlinkSync(join(other, part), link, part.endsWith(".yml") ? "file" : "dir")
      await assert.rejects(emit(), /unsafe CMS/i)
      if (side === "source") assert.equal(existsSync(output), false)
      else if (part.endsWith(".yml"))
        assert.equal(existsSync(join(output, "admin/index.htm")), false)
    })
  }
}
