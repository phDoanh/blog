import { createHash } from "node:crypto"

// Quartz's index supplies rendered body text, not Markdown or build metadata.
// Ignore reflow, but keep case, operators and numbers significant in tutorials.
export function revision(text: string): string {
  const body = text.normalize("NFC").trim().replace(/\s+/gu, " ")
  return createHash("sha256").update(body).digest("hex").slice(0, 32)
}
