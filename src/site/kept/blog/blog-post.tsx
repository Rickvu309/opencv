import { ArrowLeft, ArrowRight } from "lucide-react"

import { LandingFooter } from "../landing-footer.tsx"
import { LandingNav } from "../landing-nav.tsx"
import { formatSiteDate } from "../site-date.ts"
import { BlogAuthor } from "./blog-author.tsx"
import { BlogCoverArt } from "./blog-covers.tsx"
import { type BlogBlock, type BlogPost, findBlogPost, morePosts, readLabel } from "./blog-copy.ts"

function BlogBody({ body }: { body: readonly BlogBlock[] }) {
  return (
    <div className="blog-body">
      {body.map((block, index) => {
        if (block.kind === "h2") {
          return <h2 key={`${block.kind}-${index}`}>{block.text}</h2>
        }
        if (block.kind === "quote") {
          return (
            <blockquote key={`${block.kind}-${index}`} className="blog-pull">
              <p>{block.text}</p>
            </blockquote>
          )
        }
        return <p key={`${block.kind}-${index}`}>{block.text}</p>
      })}
    </div>
  )
}

function KeepReading({ post }: { post: BlogPost }) {
  const others = morePosts(post.slug)
  return (
    <section className="blog-more" aria-labelledby="keep-reading">
      <div className="blog-more-head">
        <h2 id="keep-reading" className="blog-more-title">
          Keep reading
        </h2>
        <a href="/blog" data-strong className="landing-link">
          All posts
          <ArrowRight aria-hidden="true" />
        </a>
      </div>
      <div className="blog-more-grid">
        {others.map((item) => (
          <a key={item.slug} href={`/blog/${item.slug}`} className="blog-more-card">
            <time className="blog-more-date" dateTime={item.date}>
              {formatSiteDate(item.date)}
            </time>
            <h3 className="blog-more-card-title">{item.title}</h3>
            <p className="blog-more-card-dek">{item.moreDek ?? item.dek}</p>
          </a>
        ))}
      </div>
    </section>
  )
}

function BlogArticle({ post }: { post: BlogPost }) {
  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid">
        <div className="landing-inset blog-page">
          <article className="blog-article">
            <a href="/blog" className="landing-link blog-back">
              <ArrowLeft aria-hidden="true" />
              Blog
            </a>
            <p className="blog-kicker">{post.category}</p>
            <h1 className="blog-post-title">{post.title}</h1>
            <p className="blog-post-dek">{post.subtitle ?? post.dek}</p>
            <p className="blog-meta" data-large>
              <BlogAuthor />
              <time dateTime={post.date}>{formatSiteDate(post.date)}</time>
              <span>{readLabel(post.body)}</span>
            </p>
            <div className="blog-cover" data-compact>
              <BlogCoverArt cover={post.cover} />
            </div>
            <BlogBody body={post.body} />
          </article>
          <KeepReading post={post} />
        </div>
      </main>
      <LandingFooter />
    </div>
  )
}

export function BlogPostPage({ slug }: { slug?: string }) {
  const post = slug ? findBlogPost(slug) : undefined
  if (!post) throw new Error(`No blog post at ${slug}`)
  return <BlogArticle post={post} />
}
