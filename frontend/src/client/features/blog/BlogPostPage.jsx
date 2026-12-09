import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  getPublishedPostBySlug,
  listPublicPosts,
  listPublicTerms,
  resolveBlogImageUrl,
} from '../../blog/services/blogService';
import { safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';
import { EmptyState } from '../../components/ui/EmptyState';
import { ROUTES } from '../../config/constants';

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

function ArticleBlock({ block }) {
  switch (block.type) {
    case 'heading':
      return block.level === 3 ? (
        <h3 className="tw-m-0 tw-pt-2 tw-text-lg tw-font-semibold tw-text-ink">{block.text}</h3>
      ) : (
        <h2 className="tw-m-0 tw-pt-3 tw-text-xl tw-font-semibold tw-text-ink">{block.text}</h2>
      );

    case 'text':
      return (
        <div className="tw-space-y-3">
          {String(block.text || '').split(/\n{2,}/).map((para, idx) => (
            <p key={idx} className="tw-m-0 tw-whitespace-pre-line tw-text-[15px] tw-leading-relaxed tw-text-ink">
              {para}
            </p>
          ))}
        </div>
      );

    case 'quote':
      return (
        <figure className="tw-m-0 tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-[var(--c-card)] tw-p-5">
          <blockquote className="tw-m-0 tw-text-base tw-italic tw-leading-relaxed tw-text-ink">
            “{block.text}”
          </blockquote>
          {block.cite && (
            <figcaption className="tw-mt-2 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">
              — {block.cite}
            </figcaption>
          )}
        </figure>
      );

    case 'image': {
      const src = safeAssetSrc(resolveBlogImageUrl(block.url));
      if (!src) return null;
      return (
        <figure className="tw-m-0 tw-overflow-hidden tw-rounded-2xl tw-border tw-border-[var(--c-line)]">
          <img
            src={src}
            alt={block.alt || 'Article image'}
            referrerPolicy="no-referrer"
            className="tw-w-full tw-max-h-[460px] tw-object-cover"
          />
          {block.alt && (
            <figcaption className="tw-px-4 tw-py-2.5 tw-text-xs tw-text-[var(--c-muted)] tw-bg-[var(--c-card)]">
              {block.alt}
            </figcaption>
          )}
        </figure>
      );
    }

    default:
      return null;
  }
}

/**
 * Customer-facing Blog Article detail page (/blog/:slug).
 */
export function BlogPostPage() {
  const { slug = '' } = useParams();
  const [state, setState] = useState({ slug: null, post: null, related: [], categories: [], tags: [] });

  const loading = state.slug !== slug;
  const post = loading ? null : state.post;

  useEffect(() => {
    let active = true;
    Promise.all([
      getPublishedPostBySlug(slug),
      listPublicPosts({ search: '', status: 'published', categoryId: 'all', page: 1, pageSize: 10 }),
      listPublicTerms('category'),
      listPublicTerms('tag'),
    ])
      .then(([postRes, allRes, catsRes, tagsRes]) => {
        if (!active) return;
        const found = postRes.ok ? postRes.data : null;
        const related = allRes.ok
          ? allRes.data.items.filter((item) => item.slug !== slug).slice(0, 3)
          : [];
        setState({
          slug,
          post: found,
          related,
          categories: catsRes.ok ? catsRes.data : [],
          tags: tagsRes.ok ? tagsRes.data : [],
        });
      })
      .catch(() => {
        if (active) setState({ slug, post: null, related: [], categories: [], tags: [] });
      });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!post) return undefined;
    const prevTitle = document.title;
    document.title = post.seoTitle || post.title;
    return () => { document.title = prevTitle; };
  }, [post]);

  const categoryName = useMemo(() => {
    if (!post?.categoryId) return 'Journal';
    return state.categories.find((c) => c.id === post.categoryId)?.name || 'Journal';
  }, [post, state.categories]);

  const tagNames = useMemo(() => {
    if (!post?.tagIds?.length) return [];
    const map = new Map(state.tags.map((t) => [t.id, t.name]));
    return post.tagIds.map((id) => map.get(id)).filter(Boolean);
  }, [post, state.tags]);

  if (loading) {
    return (
      <div className="tw-w-full tw-max-w-3xl tw-mx-auto tw-px-4 tw-py-12">
        <div className="tw-h-8 tw-w-2/3 tw-rounded-xl tw-bg-[var(--c-card)] tw-animate-pulse" />
        <div className="tw-mt-4 tw-h-64 tw-rounded-2xl tw-bg-[var(--c-card)] tw-animate-pulse" />
      </div>
    );
  }

  if (!post) {
    return (
      <div className="tw-w-full tw-max-w-3xl tw-mx-auto tw-px-4 tw-py-12">
        <EmptyState
          icon="file-text"
          title="Article not found"
          body="This post may have been moved or is not currently published."
          actionLabel="Back to Journal"
          actionTo={ROUTES.BLOG}
        />
      </div>
    );
  }

  const coverSrc = safeAssetSrc(resolveBlogImageUrl(post.imageUrl));
  const dateLabel = formatDate(post.publishedAt || post.createdAt);

  return (
    <article className="tw-w-full tw-max-w-3xl tw-mx-auto tw-px-4 lg:tw-px-6 tw-py-8 lg:tw-py-12">
      <nav aria-label="Breadcrumb" className="tw-flex tw-items-center tw-gap-2 tw-text-xs tw-text-[var(--c-muted)] tw-mb-5">
        <Link to={ROUTES.HOME} className="tw-text-[var(--c-muted)] hover:tw-text-ink tw-no-underline">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to={ROUTES.BLOG} className="tw-text-[var(--c-muted)] hover:tw-text-ink tw-no-underline">Journal</Link>
        <span aria-hidden="true">/</span>
        <span className="tw-text-ink tw-truncate">{post.title}</span>
      </nav>

      <header className="tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1.5 tw-text-xs tw-text-[var(--c-muted)]">
          <span>{categoryName}</span>
          {post.author && (
            <>
              <span aria-hidden="true">·</span>
              <span>By {post.author}</span>
            </>
          )}
          {dateLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{dateLabel}</span>
            </>
          )}
        </div>
        <h1 className="tw-m-0 tw-mt-2 tw-text-2xl lg:tw-text-4xl tw-font-semibold tw-tracking-tight tw-text-ink">
          {post.title}
        </h1>
        {post.excerpt && (
          <p className="tw-m-0 tw-mt-3 tw-text-base tw-leading-relaxed tw-text-[var(--c-muted)]">
            {post.excerpt}
          </p>
        )}
      </header>

      {coverSrc && (
        <div className="tw-mt-6 tw-overflow-hidden tw-rounded-2xl tw-border tw-border-[var(--c-line)]">
          <img
            src={coverSrc}
            alt={post.title}
            referrerPolicy="no-referrer"
            className="tw-w-full tw-max-h-[420px] tw-object-cover"
          />
        </div>
      )}

      <div className="tw-mt-6 tw-flex tw-flex-col tw-gap-5">
        {(post.blocks || []).map((block) => (
          <ArticleBlock key={block.id} block={block} />
        ))}
      </div>

      {tagNames.length > 0 && (
        <div className="tw-mt-8 tw-pt-5 tw-border-t tw-border-[var(--c-line)] tw-flex tw-flex-wrap tw-items-center tw-gap-2 tw-text-xs tw-text-[var(--c-muted)]">
          <span className="tw-font-medium tw-text-ink">Topics:</span>
          {tagNames.map((tag, idx) => (
            <React.Fragment key={tag}>
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span>#{tag}</span>
            </React.Fragment>
          ))}
        </div>
      )}

      {state.related.length > 0 && (
        <section className="tw-mt-10 tw-pt-8 tw-border-t tw-border-[var(--c-line)]">
          <h2 className="tw-m-0 tw-mb-4 tw-text-lg tw-font-semibold tw-text-ink">More from the Journal</h2>
          <div className="tw-grid tw-grid-cols-1 sm:tw-grid-cols-3 tw-gap-4">
            {state.related.map((item) => (
              <Link
                key={item.id}
                to={`/blog/${item.slug}`}
                className="tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-p-4 tw-text-ink tw-no-underline hover:tw-bg-[var(--c-card)] tw-transition-colors"
              >
                <div className="tw-text-sm tw-font-semibold tw-leading-snug">{item.title}</div>
                <div className="tw-mt-1.5 tw-text-xs tw-text-[var(--c-muted)]">
                  {formatDate(item.publishedAt || item.createdAt)}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}

export default BlogPostPage;
