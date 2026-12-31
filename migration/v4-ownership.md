# Quartz v4 ownership and v5.6.0 handoff

[Path register](v4-ownership.tsv) covers the **366 entries in reviewed dev and one deletion**. This is a source review for local 03A/B, not a parity report. **All site behavior is unverified by this register**, including anything with a native replacement or retained source. Units 04–06 are pending. No release, deployment, schedule change or upstream patch is authorized.

## Frozen comparison

| Input | Commit                                     | Scope                                                      |
| ----- | ------------------------------------------ | ---------------------------------------------------------- |
| Base  | `930eb1c41397b48d371ae6b458814df1c1a06e9c` | Actual merge base, 285 paths; not the v4.5.1 package tag   |
| Audit | `b515f52dc9fd007d42797a2d24a1a60cb5bf2d76` | 333 entries before PR #43                                  |
| Dev   | `741f9c2d79f88da1ef24846ec59477d81ffcb587` | Reviewed origin/dev after #43; recover v4 from this commit |
| Tag   | `c133b7950103698a4fdeb8262f14642c1523d9da` | Quartz v5.6.0, not an integrated site                      |

- **Base → dev:** 242 identical (134 engine, 91 docs, 17 support), 42 modified, 82 added. The only deletion is `content/.gitkeep`. Its replacement is a mode-160000 gitlink, not a directory of parent blobs: `content@1eca7452dba731faf6c3487be252d200bab9f96a`. Preserve the pointer and `.gitmodules`; review CMS and editorial files separately at that revision.
- **PR #43:** 32 new files under `tests/site/` (23 fixtures), one new non-publishing workflow and two modified package files. Preserve the v4 review gate and exact browser pin. No application, editorial or existing workflow change in that PR.
- **Inside `quartz/`:** 209 dev entries, 34 modified and 41 added vs base. Of those 75 differences, 26 are mixed, 40 site-owned (including 17 static assets and one theme), four vendor assets, two graph derivatives and three nonfunctional upstream edits. Comparing dev directly with the **unmodified tag**, 33 paths match, 65 differ, 111 disappear and 149 arrive (247 tag entries). A missing path is not proof of a lost or restored feature.

The TSV is sorted by path over the base/dev union. Object columns are 12-digit Git prefixes at that exact path (`-` absent); `tag` is for comparison, not a proposed overwrite. `fork` compares base → dev; `pr43` compares audit → dev. `=` means identical mode, type and object, or absent in both; A/M/D mean added/modified/deleted without rename detection. Use `git ls-tree -r 741f9c2d -- "$path"` for the full original ID and `git diff 930eb1c4 741f9c2d -- "$path"` for the hunks.

The local v4 staging archive stays **outside** the tracked tree, build inputs and site output. Recreate in a fresh temporary directory with `git archive 741f9c2d79f88da1ef24846ec59477d81ffcb587 | tar -x -C "$empty_dir"`; Git archives do not include the nested repository. The commit, not a machine-local copy, is the durable reference.

## Dispositions and remaining evidence

A `+` combines responsibilities. The owner describes provenance, not exclusive authorship. For `mixed` and `derivative`, only the documented site behavior belongs to the blog. Do not copy the surrounding v4 renderer or optimize upstream, third-party, generated or editorial material.

| Register value            | Decision                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| engine / native           | Use the tagged engine and applicable separately pinned plugins. Drop compiler-only and SPA cleanup deltas. Native behavior still needs site tests.                                                                                                                                                                                                                                                                 |
| reference / repo / retain | Treat v4 docs as historical, keep repository policy separate from engine imports, preserve identified inputs and license. Keep **all eight** existing workflows intact, including disabled scheduled sync. Do not import tag automation or sample content.                                                                                                                                                         |
| baseline / build          | Preserve #43 contracts and fixtures as evidence, not production input. Reconcile v5 runtime, declarations, dependencies and locks separately from site testing and lint tooling. Do not transplant a v4 lock.                                                                                                                                                                                                      |
| asset / style             | Preserve all 21 dev static files byte-for-byte, including vendor files and four overrides at tag paths. Preserve `custom.scss` except the old `@use "./base.scss";` because v5 componentResources emits base separately. Check rendered CSS, URLs and active manifest independently.                                                                                                                               |
| omit                      | Do not reintroduce the placeholder or dormant Link. Deleted Translation/Hantext, disabled analytics and closed PR #42 are not restoration sources.                                                                                                                                                                                                                                                                 |
| 03                        | Foundation only: explicit publish, eight ignores, analytics off, site identity, locale, modified date priority, filtered output, reviewed CMS/asset boundary and clean local plugin proof. Neither tag defaults nor a successful build prove eligibility.                                                                                                                                                          |
| 04                        | Port presentation and tools via supported configuration, callbacks and local shell, article and resource plugins. Verify paths and aliases, original discussion keys, rendering, responsive layouts, search, Explorer, five same-directory siblings excluding self, footer, themes, CMS, contributors, sharing, both marked tables with native fallback, metadata, sitemap and full-HTML RSS capped at 30.         |
| 05                        | Local Garden pages and worker. Preserve `quartz-bookmarks`, `graph-visited` and recoverable originals across same-origin rollback. Separate membership from verified offline availability. Failed storage must not show saved; failed download keeps membership with “Saved, not available offline” and Retry. Test nested `/blog/` entry, fresh offline tabs, index, eviction, removal races and fallback vs 404. |
| 06                        | Isolate graph mounts and cleanup before restoring See links (interaction reference `d3db5936`). One-hop in/out plus permitted tags, never `explorable`; Garden remains saved-only including isolates. Verify focus, touch, zoom, theme, resize, stale SPA draws and Open Garden without a renderer.                                                                                                                |

Native candidates in the tag: `quartz/components/Head.tsx` supplies canonical links except on 404, `quartz/plugins/builtins/contentIndex.ts` serializes real dates but omits stand-ins, and `quartz/components/scripts/popover.inline.ts` listens for `render`. Verify these before adding local code. None alone covers the remaining site metadata, saved-note ordering or dynamic previews. Escalate a missing extension point instead of patching core.

The `cases` column points to ID families in [the acceptance inventory](../tests/site/CASES.md), not passing executions. A dash marks non-reader work or harness material. Require before/after evidence on the same content, negative controls and authorized integration checks before closing a gap. The verified v4 release remains a prerequisite for integration into dev.

## Recheck the inventory

Run in Bash at repository root with all four objects present. This checks both deltas and every object column, including names with spaces. It deliberately ignores tag-only paths in the register.

```bash
set -euo pipefail
export LC_ALL=C
base=930eb1c4 audit=b515f52d dev=741f9c2d tag=c133b795
map=migration/v4-ownership.tsv
test "$(git merge-base "$dev" "$tag")" = "$(git rev-parse "$base")"
test "$(git rev-parse "$dev^1")" = "$(git rev-parse "$audit")"
awk -F '\t' 'NR>1 && (NF!=10 || !$7 || !$8 || !$9 || !$10 || seen[$1]++) {exit 1}
  END {if (NR!=368) exit 1}' "$map"
for pair in "$base:5" "$audit:6"; do
  git diff --no-renames --name-status "${pair%:*}" "$dev" | sort |
    diff -u - <(awk -F '\t' -v c="${pair#*:}" 'NR>1 && $c!="=" {print $c FS $1}' "$map" | sort)
done
for pair in "$base:2" "$dev:3" "$tag:4"; do
  git ls-tree -r "${pair%:*}" | awk -F '\t' -v c="${pair#*:}" '
    NR==FNR {if (NR>1) expected[$1]=$c; next}
    c!=4 || $2 in expected {split($1,a," "); actual[$2]=substr(a[3],1,12)}
    END {
      for (p in expected) if (expected[p] != (p in actual ? actual[p] : "-")) {print p; bad=1}
      for (p in actual) if (!(p in expected)) {print p; bad=1}
      exit bad
    }' "$map" -
done
git diff --no-renames --name-status "$dev" "$tag" -- quartz | cut -f1 | sort | uniq -c
```

## Foundation review on current dev

The register above stays frozen at PR #43. The review base is now `c48430708cf91810cbba5b9509beed4ed558d63b`. The only change since that inventory is the content gitlink, now `5f7c1bcda6fadbba46c3a2e3b1cb6a6c5d561c81`. Do not restore the old pointer. Recheck these comparisons if dev, content or the upstream pin moves:

```bash
git diff --name-status 741f9c2d c4843070  # content only
git diff --name-status c133b795 HEAD -- quartz  # 21 retained assets and custom.scss
git diff --exit-code c4843070 HEAD -- quartz/static .gitmodules content tests/site .github ':!.github/workflows/site-contracts.yaml'
```

The [PR check](../.github/workflows/site-contracts.yaml) selects the contract by the tested package version. V4 keeps the browser suite and its one known type diagnostic. V5 checks both TypeScript projects without that exception, runs Node tests and verifies synthetic publication, including withheld files and the CMS pair. It does **not** certify the reader flows in units 04–06. No publishing workflow changes here. Do not promote this foundation alone to production.
