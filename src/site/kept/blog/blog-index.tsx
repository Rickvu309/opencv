import { LandingFooter } from "../landing-footer.tsx"
import { LandingNav } from "../landing-nav.tsx"
import { formatSiteDate } from "../site-date.ts"
import { BlogAuthor } from "./blog-author.tsx"
import { BlogCoverArt } from "./blog-covers.tsx"
import { BLOG_DESCRIPTION, BLOG_POSTS, type BlogPost, readLabel } from "./blog-copy.ts"

function FeaturedPost({ post }: { post: BlogPost }) {
  return (
    <section className="blog-featured" aria-label="Featured post">
      <article>
        <a href={`/blog/${post.slug}`} className="blog-featured-link">
          <div className="blog-featured-cover">
            <div className="blog-cover">
              <BlogCoverArt cover={post.cover} decorative />
            </div>
          </div>
          <div className="blog-featured-copy">
            <p className="blog-kicker">{post.category}</p>
            <h2 className="blog-featured-title">{post.title}</h2>
            <p className="blog-featured-dek">{post.dek}</p>
            <p className="blog-meta">
              <BlogAuthor />
              <time dateTime={post.date}>{formatSiteDate(post.date)}</time>
              <span>{readLabel(post.body)}</span>
            </p>
          </div>
        </a>
      </article>
    </section>
  )
}

function PostRow({ post }: { post: BlogPost }) {
  return (
    <a href={`/blog/${post.slug}`} className="blog-row">
      <time className="blog-row-date" dateTime={post.date}>
        {formatSiteDate(post.date)}
      </time>
      <span className="blog-row-copy">
        <h3 className="blog-row-title">{post.title}</h3>
        <span className="blog-row-dek">{post.dek}</span>
      </span>
      <span className="blog-row-read">{readLabel(post.body)}</span>
    </a>
  )
}

export function BlogIndexPage() {
  const [featured, ...rest] = BLOG_POSTS
  if (!featured) return null

  return (
    <div className="landing-root">
      <LandingNav />
      <main className="landing-grid">
        <div className="landing-inset blog-page">
          <header className="blog-header">
            <h1 className="landing-section-title">Blog</h1>
            <p className="landing-section-body">{BLOG_DESCRIPTION}</p>
          </header>
        </div>
        <FeaturedPost post={featured} />
        <div className="landing-inset blog-page">
          <section className="blog-list-section" aria-labelledby="all-posts">
            <h2 id="all-posts" className="blog-list-title">
              All posts
            </h2>
            <ul className="blog-list">
              {rest.map((post) => (
                <li key={post.slug}>
                  <PostRow post={post} />
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <LandingFooter />
    </div>
  )
}
