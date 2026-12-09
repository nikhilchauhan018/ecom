import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  listPublicPosts,
  listPublicTerms,
  resolveBlogImageUrl,
} from '../../blog/services/blogService';
import { safeAssetSrc } from '../../../admin/features/appearance/appearanceUtils';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ROUTES } from '../../config/constants';

const COVER_TONES = ['#e7e2d8', '#dde5e1', '#ebdedb', '#dce2ea'];

function estimateReadMinutes(blocks = []) {
  const words = blocks.reduce((sum, block) => {
    const text = block?.text || '';
    return sum + (text ? text.trim().split(/\s+/).length : 0);
  }, 0);
  return Math.max(1, Math.round(words / 180));
}

function formatDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/**
 * Customer-facing Storefront Journal / Blog index (/blog).
 * Reads live published posts and categories from the shared Blog service.
 */
export function BlogListPage() {
  const [posts, setPosts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      listPublicPosts({ search: '', status: 'published', categoryId: 'all', page: 1, pageSize: 50 }),
      listPublicTerms('category'),
    ])
      .then(([postsRes, catsRes]) => {
        if (!active) return;
        setPosts(postsRes.ok ? postsRes.data.items : []);
        setCategories(catsRes.ok ? catsRes.data : []);
        setLoading(false);
      })
      .catch(() => {
        if (active) {
          setPosts([]);
          setCategories([]);
          setLoading(false);
        }
      });
    return () => { active = false; };
  }, []);

  const categoryMap = useMemo(
    () => new Map(categories.map((cat) => [cat.id, cat.name])),
    [categories],
  );

  const visiblePosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts.filter((post) => {
      if (selectedCategory !== 'all' && post.categoryId !== selectedCategory) return false;
      if (!q) return true;
      const bodyText = (post.blocks || []).map((b) => b.text || '').join(' ');
      return `${post.title} ${post.excerpt || ''} ${bodyText}`.toLowerCase().includes(q);
    });
  }, [posts, selectedCategory, search]);

  return (
    <div className="tw-w-full tw-max-w-7xl tw-mx-auto tw-px-4 lg:tw-px-8 tw-py-8 lg:tw-py-12">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-4 tw-pb-6 tw-border-b tw-border-[var(--c-line)]">
        <div>
          <p className="tw-m-0 tw-text-xs tw-font-medium tw-text-[var(--c-muted)]">Journal</p>
          <h1 className="tw-m-0 tw-mt-1 tw-text-2xl lg:tw-text-3xl tw-font-semibold tw-tracking-tight tw-text-ink">
            Stories, Style & Care Guides
          </h1>
          <p className="tw-m-0 tw-mt-1.5 tw-text-sm tw-text-[var(--c-muted)]">
            Sizing advice, fabric care tips, and seasonal notes from our studio.
          </p>
        </div>

        <div className="tw-relative tw-w-full sm:tw-w-64">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search articles..."
            aria-label="Search blog articles"
            className="tw-w-full tw-h-10 tw-rounded-xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-pl-9 tw-pr-3.5 tw-text-sm tw-text-ink"
          />
          <span className="tw-absolute tw-left-3 tw-top-3 tw-text-[var(--c-muted)] tw-pointer-events-none">
            <Icon name="search" size={15} />
          </span>
        </div>
      </header>

      {categories.length > 0 && (
        <div className="tw-mt-5 tw-flex tw-items-center tw-gap-2 tw-overflow-x-auto tw-pb-2">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`tw-h-9 tw-rounded-lg tw-border-0 tw-px-3.5 tw-text-xs tw-font-medium tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
              selectedCategory === 'all'
                ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
            }`}
          >
            All articles
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`tw-h-9 tw-rounded-lg tw-border-0 tw-px-3.5 tw-text-xs tw-font-medium tw-whitespace-nowrap tw-shrink-0 tw-transition-colors ${
                selectedCategory === cat.id
                  ? 'tw-bg-[var(--brand)] tw-text-[var(--brand-contrast)]'
                  : 'tw-bg-[var(--c-card)] tw-text-ink hover:tw-opacity-85'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="tw-mt-8 tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-6">
          {Array.from({ length: 3 }, (_, idx) => (
            <div key={idx} className="tw-h-72 tw-rounded-2xl tw-bg-[var(--c-card)] tw-animate-pulse" />
          ))}
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="tw-mt-8">
          <EmptyState
            icon="file-text"
            title="No articles found"
            body="Try clearing your search filter or check back soon for new stories."
            actionLabel="Explore shop"
            actionTo={ROUTES.SHOP}
          />
        </div>
      ) : (
        <div className="tw-mt-8 tw-grid tw-grid-cols-1 sm:tw-grid-cols-2 lg:tw-grid-cols-3 tw-gap-6">
          {visiblePosts.map((post, idx) => {
            const coverSrc = safeAssetSrc(resolveBlogImageUrl(post.imageUrl));
            const categoryName = post.categoryId ? categoryMap.get(post.categoryId) : 'Journal';
            const readMins = estimateReadMinutes(post.blocks);
            const dateLabel = formatDate(post.publishedAt || post.createdAt);
            const previewText =
              post.excerpt ||
              post.blocks?.find((b) => b.type === 'text')?.text ||
              'Read the full guide from our studio.';

            return (
              <article
                key={post.id}
                className="tw-group tw-flex tw-flex-col tw-rounded-2xl tw-border tw-border-[var(--c-line)] tw-bg-white tw-overflow-hidden hover:tw-shadow-sm tw-transition-shadow"
              >
                <Link
                  to={`/blog/${post.slug}`}
                  className="tw-block tw-aspect-[16/10] tw-w-full tw-overflow-hidden tw-no-underline"
                  style={{ backgroundColor: COVER_TONES[idx % COVER_TONES.length] }}
                >
                  {coverSrc ? (
                    <img
                      src={coverSrc}
                      alt={post.title}
                      referrerPolicy="no-referrer"
                      className="tw-h-full tw-w-full tw-object-cover tw-transition-transform tw-duration-300 group-hover:tw-scale-105"
                    />
                  ) : (
                    <div className="tw-h-full tw-w-full tw-flex tw-items-end tw-p-5">
                      <span className="tw-text-xs tw-font-medium tw-text-ink/70">{categoryName}</span>
                    </div>
                  )}
                </Link>

                <div className="tw-p-5 tw-flex tw-flex-1 tw-flex-col tw-justify-between tw-gap-4">
                  <div>
                    <div className="tw-flex tw-flex-wrap tw-items-center tw-gap-1.5 tw-text-xs tw-text-[var(--c-muted)]">
                      <span>{categoryName}</span>
                      {dateLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{dateLabel}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{readMins} min read</span>
                    </div>
                    <h2 className="tw-m-0 tw-mt-2 tw-text-lg tw-font-semibold tw-leading-snug tw-text-ink">
                      <Link to={`/blog/${post.slug}`} className="tw-text-ink tw-no-underline hover:tw-underline">
                        {post.title}
                      </Link>
                    </h2>
                    <p className="tw-m-0 tw-mt-2 tw-text-sm tw-leading-relaxed tw-text-[var(--c-muted)] tw-line-clamp-3">
                      {previewText}
                    </p>
                  </div>

                  <Link
                    to={`/blog/${post.slug}`}
                    className="tw-text-sm tw-font-medium tw-text-[var(--brand)] tw-no-underline hover:tw-underline"
                  >
                    Read article →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default BlogListPage;
