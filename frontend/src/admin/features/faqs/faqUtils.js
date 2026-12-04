export const FAQ_STATUS_LABELS = {
  published: 'Published',
  draft: 'Draft',
};

export const FAQ_PLACEMENTS = [
  {
    code: 'help_center',
    label: 'Help Center (/faqs)',
    description: 'Primary storefront FAQ page grouped by category',
  },
  {
    code: 'product_page',
    label: 'Product Pages',
    description: 'Shown inside the Q&A / Shipping accordion on product pages',
  },
  {
    code: 'checkout',
    label: 'Checkout & Cart',
    description: 'Quick reassurance answers near payment & delivery options',
  },
  {
    code: 'returns_page',
    label: 'Returns & Tracking',
    description: 'Displayed on order tracking and return request screens',
  },
];

export function faqStatusLabel(status) {
  return FAQ_STATUS_LABELS[status] || 'Draft';
}

export function faqStatusTone(status) {
  return status === 'published' ? 'success' : 'neutral';
}

export function getFaqPlacementMeta(code) {
  return FAQ_PLACEMENTS.find((item) => item.code === code) || FAQ_PLACEMENTS[0];
}

export function slugifyFaqCategory(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function reorderFaqItems(items, index, direction) {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || index >= items.length || target < 0 || target >= items.length) {
    return items;
  }
  const next = items.slice();
  const [moved] = next.splice(index, 1);
  next.splice(target, 0, moved);
  return next.map((item, idx) => ({ ...item, order: idx + 1 }));
}

export function summarizeFaqs(faqs, categories = []) {
  let published = 0;
  let draft = 0;
  let featured = 0;
  let helpfulYes = 0;
  let helpfulTotal = 0;

  for (const faq of faqs) {
    if (faq.status === 'published') published += 1;
    else draft += 1;
    if (faq.featured) featured += 1;
    const yes = Number(faq.helpfulYes) || 0;
    const no = Number(faq.helpfulNo) || 0;
    helpfulYes += yes;
    helpfulTotal += yes + no;
  }

  const activeCategories = categories.filter((c) => c.status === 'published').length;
  const helpfulRate = helpfulTotal > 0 ? Math.round((helpfulYes / helpfulTotal) * 100) : 0;

  return {
    total: faqs.length,
    published,
    draft,
    featured,
    activeCategories,
    totalCategories: categories.length,
    helpfulRate,
    helpfulVotes: helpfulTotal,
  };
}

export function validateFaqForm(values) {
  const errors = {};
  const question = String(values.question || '').trim();
  const answer = String(values.answer || '').trim();

  if (!question) {
    errors.question = 'Question is required.';
  } else if (question.length < 8) {
    errors.question = 'Enter a clearer question (at least 8 characters).';
  } else if (question.length > 240) {
    errors.question = 'Keep the question under 240 characters.';
  }

  if (!answer) {
    errors.answer = 'Answer is required.';
  } else if (answer.length < 15) {
    errors.answer = 'Provide a helpful answer (at least 15 characters).';
  } else if (answer.length > 3000) {
    errors.answer = 'Answer must be under 3,000 characters.';
  }

  if (!values.categoryId) {
    errors.categoryId = 'Select a category for this FAQ.';
  }

  if (!Array.isArray(values.placements) || values.placements.length === 0) {
    errors.placements = 'Choose at least one storefront placement.';
  }

  const order = Number(values.order);
  if (!Number.isFinite(order) || order < 1 || order > 999) {
    errors.order = 'Display order must be between 1 and 999.';
  }

  return errors;
}

export function validateFaqCategoryForm(values) {
  const errors = {};
  const name = String(values.name || '').trim();
  const slug = slugifyFaqCategory(values.slug || name);

  if (!name) {
    errors.name = 'Category name is required.';
  } else if (name.length > 80) {
    errors.name = 'Category name must be under 80 characters.';
  }

  if (!slug) {
    errors.slug = 'Enter a valid URL slug.';
  }

  const order = Number(values.order);
  if (!Number.isFinite(order) || order < 1 || order > 999) {
    errors.order = 'Display order must be between 1 and 999.';
  }

  return errors;
}

export function formatFaqDate(iso, locale = 'en-US') {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}
