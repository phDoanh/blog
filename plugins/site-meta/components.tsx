import { cloneElement, isValidElement, toChildArray } from "preact"
import type { QuartzComponent, QuartzComponentProps } from "../../quartz/components/types"
import { siteBasePath } from "../../quartz/util/basePath"
import { dateIsFromFrontmatter, realDate } from "../../quartz/util/dates"
import { unescapeHTML } from "../../quartz/util/escape"
import { joinSegments, simplifySlug } from "../../quartz/util/path"
import type { FullSlug } from "../../quartz/util/path"

const author = { "@type": "Person", name: "Doanh" }
const home = ({ cfg, ctx }: QuartzComponentProps) => siteBasePath(ctx.argv, cfg.baseUrl) + "/"

// Compose the native head instead of reimplementing its versioned CSS/JS, icon
// sprite, canonical, feed discovery, social images and plugin-provided resources.
export function withMetadata(Head: QuartzComponent): QuartzComponent {
  return (props) => {
    const { cfg, fileData } = props
    const { slug, frontmatter: fm } = fileData
    const root = home(props)
    const assets = root + "static/"
    const title = (fm?.title ?? cfg.pageTitle) + (cfg.pageTitleSuffix ?? "")
    const description =
      fm?.socialDescription ?? fm?.description ?? unescapeHTML(fileData.description?.trim() ?? "")
    const lang = fm?.lang ?? cfg.locale.split("-")[0] ?? "en"
    const labels = fileData.tagLabels as Record<string, string> | undefined
    const tags = (fm?.tags ?? []).map((tag) => labels?.[tag] ?? tag)
    const canonical = joinSegments(`https://${cfg.baseUrl}`, encodeURI(simplifySlug(slug!)))
    // File creation may be checkout time. Only a publication date declared
    // by the author (including Quartz's normalized aliases) is meaningful.
    const published = realDate(fileData, "published")
    const structured = {
      "@context": "https://schema.org",
      "@type": "WebPage",
      "@id": canonical,
      url: canonical,
      name: title,
      headline: title,
      description: description || undefined,
      inLanguage: lang,
      dateModified: realDate(fileData, "modified")?.toISOString(),
      datePublished: dateIsFromFrontmatter(fileData, published, "published")
        ? published?.toISOString()
        : undefined,
      author,
      publisher: author,
      mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
      keywords: tags.join(", ") || undefined,
    }
    const native = Head(props)
    const children = toChildArray(native.props.children).filter(
      (child) =>
        !(
          isValidElement(child) &&
          child.type === "link" &&
          "rel" in child.props &&
          child.props.rel === "icon"
        ),
    )
    return cloneElement(
      native,
      {},
      children,
      <>
        <link rel="icon" type="image/png" href={assets + "favicon-96x96.png"} sizes="96x96" />
        <link rel="icon" type="image/svg+xml" href={assets + "favicon.svg"} />
        <link rel="shortcut icon" href={assets + "favicon.ico"} />
        <link rel="apple-touch-icon" sizes="180x180" href={assets + "apple-touch-icon.png"} />
        <link rel="manifest" href={root + "site.webmanifest"} />
        <link rel="stylesheet" href={assets + "fonts/font-style.css"} data-persist />
        <meta name="apple-mobile-web-app-title" content="BlogbyD" />
        <meta name="blog-root" content={root} />
        <meta name="base-url" content={cfg.baseUrl} />
        <meta name="author" content={author.name} />
        <meta name="tags" content={tags.join(",")} />
        <meta name="locale" content={cfg.locale} />
        <meta name="language" content={lang} />
        <meta
          name="robots"
          content={
            slug === "404"
              ? "noindex"
              : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
          }
        />
        {slug !== "404" && cfg.baseUrl && (
          // A script is raw text, not an HTML text node. Escape markup delimiters
          // rather than HTML-encoding JSON quotes or permitting a closing script.
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(structured).replaceAll("<", "\\u003c"),
            }}
          />
        )}
      </>,
    )
  }
}

// Keep Quartz's fallback case lookup script, even when restyling the 404 body.
export function withNotFoundCopy(Body: QuartzComponent): QuartzComponent {
  return (props) => {
    const native = Body(props)
    return cloneElement(
      native,
      {},
      toChildArray(native.props.children).map((child) => {
        if (!isValidElement(child)) return child
        if (child.type === "h1") return <h1>Page Not Found!</h1>
        if (child.type === "p") return <p>Either this page is private or doesn't exist.</p>
        if (child.type === "a") return <a href={home(props)}>Return to Homepage</a>
        return child
      }),
    )
  }
}

export function discussion(props: QuartzComponentProps, original: string) {
  const { cfg, fileData } = props
  const enabled = fileData.frontmatter?.comments
  if (
    ["404", "bookmarks", "offline"].includes(fileData.slug!) ||
    (enabled !== undefined && (!enabled || enabled === "false"))
  )
    return null

  // Giscus looks up discussions by URL *after* a redirect. Pin only a changed
  // source identity to its old absolute URL; an unchanged page still uses url.
  const oldPath = simplifySlug(original as FullSlug)
  const changed = cfg.baseUrl && oldPath !== simplifySlug(fileData.slug!)
  const base = `https://${cfg.baseUrl}`
  return (
    <div
      id="comment-box"
      class="giscus"
      data-repo="PhDoanh/blog"
      data-repo-id="R_kgDOPFpROQ"
      data-category="Announcements"
      data-category-id="DIC_kwDOPFpROc4CsZgE"
      data-mapping={changed ? "specific" : "url"}
      data-term={changed ? joinSegments(base, encodeURI(oldPath)) : undefined}
      data-strict="1"
      data-reactions-enabled="1"
      data-input-position="top"
      data-light-theme="light"
      data-dark-theme="dark"
      data-theme-url={joinSegments(base, "static/giscus")}
      data-lang="en"
    />
  )
}
