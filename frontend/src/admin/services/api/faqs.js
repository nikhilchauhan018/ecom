import { initialFaqCategories, initialFaqs } from '../../data/faqs.mock';
import {
  reorderFaqItems,
  slugifyFaqCategory,
  summarizeFaqs,
} from '../../features/faqs/faqUtils';

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

let categoryStore = initialFaqCategories.map((c) => ({ ...c }));
let faqStore = initialFaqs.map((f) => ({ ...f, placements: [...f.placements] }));
let nextCategoryNum = 6;
let nextFaqNum = 111;

const cloneCategory = (cat) => ({ ...cat });
const cloneFaq = (faq) => ({ ...faq, placements: [...faq.placements] });

function enrichFaq(faq) {
  const category = categoryStore.find((c) => c.id === faq.categoryId);
  return {
    ...cloneFaq(faq),
    categoryName: category?.name || 'Uncategorized',
    categorySlug: category?.slug || 'uncategorized',
  };
}

export async function listFaqCategories({ search = '', status = '' } = {}) {
  await delay(100);
  const q = search.trim().toLowerCase();

  const counts = {};
  for (const faq of faqStore) {
    counts[faq.categoryId] = (counts[faq.categoryId] || 0) + 1;
  }

  let rows = categoryStore
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((cat) => ({
      ...cloneCategory(cat),
      faqCount: counts[cat.id] || 0,
    }));

  if (status) rows = rows.filter((c) => c.status === status);
  if (q) {
    rows = rows.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q),
    );
  }

  return {
    data: rows,
    total: rows.length,
    summary: {
      total: categoryStore.length,
      published: categoryStore.filter((c) => c.status === 'published').length,
      draft: categoryStore.filter((c) => c.status === 'draft').length,
      totalFaqs: faqStore.length,
    },
  };
}

export async function createFaqCategory(payload) {
  await delay(140);
  const slug = slugifyFaqCategory(payload.slug || payload.name);
  if (categoryStore.some((c) => c.slug === slug)) {
    throw new Error(`A category with slug "${slug}" already exists.`);
  }
  const created = {
    id: `faq-cat-${nextCategoryNum++}`,
    name: String(payload.name || '').trim(),
    slug,
    description: String(payload.description || '').trim(),
    order: Number(payload.order) || categoryStore.length + 1,
    status: payload.status === 'draft' ? 'draft' : 'published',
    updatedAt: new Date().toISOString(),
  };
  categoryStore = [...categoryStore, created];
  return cloneCategory(created);
}

export async function updateFaqCategory(id, payload) {
  await delay(140);
  const idx = categoryStore.findIndex((c) => c.id === id);
  if (idx === -1) throw new Error('FAQ category not found.');
  const slug = slugifyFaqCategory(payload.slug || payload.name);
  if (categoryStore.some((c) => c.id !== id && c.slug === slug)) {
    throw new Error(`Another category already uses slug "${slug}".`);
  }
  const updated = {
    ...categoryStore[idx],
    name: String(payload.name || '').trim(),
    slug,
    description: String(payload.description || '').trim(),
    order: Number(payload.order) || categoryStore[idx].order,
    status: payload.status === 'draft' ? 'draft' : 'published',
    updatedAt: new Date().toISOString(),
  };
  categoryStore = categoryStore.map((c, i) => (i === idx ? updated : c));
  return cloneCategory(updated);
}

export async function toggleFaqCategoryStatus(id) {
  await delay(100);
  const existing = categoryStore.find((c) => c.id === id);
  if (!existing) throw new Error('FAQ category not found.');
  const updated = {
    ...existing,
    status: existing.status === 'published' ? 'draft' : 'published',
    updatedAt: new Date().toISOString(),
  };
  categoryStore = categoryStore.map((c) => (c.id === id ? updated : c));
  return cloneCategory(updated);
}

export async function reorderFaqCategory(id, direction) {
  await delay(90);
  const ordered = categoryStore.slice().sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((c) => c.id === id);
  if (index === -1) throw new Error('FAQ category not found.');
  categoryStore = reorderFaqItems(ordered, index, direction);
  return categoryStore.map(cloneCategory);
}

export async function deleteFaqCategory(id) {
  await delay(130);
  const existing = categoryStore.find((c) => c.id === id);
  if (!existing) throw new Error('FAQ category not found.');
  const linkedCount = faqStore.filter((f) => f.categoryId === id).length;
  if (linkedCount > 0) {
    throw new Error(
      `Cannot delete "${existing.name}" while ${linkedCount} FAQ${linkedCount === 1 ? '' : 's'} belong to it. Reassign or delete those FAQs first.`,
    );
  }
  categoryStore = categoryStore
    .filter((c) => c.id !== id)
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => ({ ...c, order: idx + 1 }));
  return { deleted: id };
}

export async function listFaqs({
  search = '',
  categoryId = '',
  status = '',
  placement = '',
  sort = 'order',
  dir = 'asc',
  page = 1,
  perPage = 10,
} = {}) {
  await delay(120);
  const q = search.trim().toLowerCase();

  let rows = faqStore.map(enrichFaq);

  if (categoryId) rows = rows.filter((f) => f.categoryId === categoryId);
  if (status) rows = rows.filter((f) => f.status === status);
  if (placement) rows = rows.filter((f) => f.placements.includes(placement));
  if (q) {
    rows = rows.filter(
      (f) =>
        f.question.toLowerCase().includes(q) ||
        f.answer.toLowerCase().includes(q) ||
        f.categoryName.toLowerCase().includes(q),
    );
  }

  const mult = dir === 'desc' ? -1 : 1;
  rows.sort((a, b) => {
    if (sort === 'question') return a.question.localeCompare(b.question) * mult;
    if (sort === 'category') return a.categoryName.localeCompare(b.categoryName) * mult;
    if (sort === 'updatedAt') return (new Date(a.updatedAt) - new Date(b.updatedAt)) * mult;
    if (sort === 'helpful') return ((a.helpfulYes || 0) - (b.helpfulYes || 0)) * mult;
    return (a.order - b.order) * mult;
  });

  const total = rows.length;
  const safePerPage = Math.max(1, Number(perPage) || 10);
  const totalPages = Math.max(1, Math.ceil(total / safePerPage));
  const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const start = (currentPage - 1) * safePerPage;
  const pageData = rows.slice(start, start + safePerPage);

  return {
    data: pageData,
    allPublished: faqStore
      .filter((f) => f.status === 'published')
      .sort((a, b) => a.order - b.order)
      .map(enrichFaq),
    categories: categoryStore.slice().sort((a, b) => a.order - b.order).map(cloneCategory),
    summary: summarizeFaqs(faqStore, categoryStore),
    meta: {
      page: currentPage,
      perPage: safePerPage,
      total,
      totalPages,
    },
  };
}

export async function getFaq(id) {
  await delay(100);
  const found = faqStore.find((f) => f.id === id);
  if (!found) throw new Error('FAQ not found.');
  return {
    faq: enrichFaq(found),
    categories: categoryStore.slice().sort((a, b) => a.order - b.order).map(cloneCategory),
  };
}

export async function createFaq(payload) {
  await delay(150);
  const created = {
    id: `faq-${nextFaqNum++}`,
    categoryId: payload.categoryId,
    question: String(payload.question || '').trim(),
    answer: String(payload.answer || '').trim(),
    placements: Array.isArray(payload.placements) ? [...payload.placements] : ['help_center'],
    order: Number(payload.order) || faqStore.length + 1,
    featured: Boolean(payload.featured),
    includeInSchema: payload.includeInSchema !== false,
    status: payload.status === 'draft' ? 'draft' : 'published',
    helpfulYes: 0,
    helpfulNo: 0,
    updatedAt: new Date().toISOString(),
  };
  faqStore = [...faqStore, created];
  return enrichFaq(created);
}

export async function updateFaq(id, payload) {
  await delay(150);
  const idx = faqStore.findIndex((f) => f.id === id);
  if (idx === -1) throw new Error('FAQ not found.');
  const updated = {
    ...faqStore[idx],
    categoryId: payload.categoryId,
    question: String(payload.question || '').trim(),
    answer: String(payload.answer || '').trim(),
    placements: Array.isArray(payload.placements) ? [...payload.placements] : faqStore[idx].placements,
    order: Number(payload.order) || faqStore[idx].order,
    featured: Boolean(payload.featured),
    includeInSchema: Boolean(payload.includeInSchema),
    status: payload.status === 'draft' ? 'draft' : 'published',
    updatedAt: new Date().toISOString(),
  };
  faqStore = faqStore.map((f, i) => (i === idx ? updated : f));
  return enrichFaq(updated);
}

export async function toggleFaqStatus(id) {
  await delay(100);
  const existing = faqStore.find((f) => f.id === id);
  if (!existing) throw new Error('FAQ not found.');
  const updated = {
    ...existing,
    status: existing.status === 'published' ? 'draft' : 'published',
    updatedAt: new Date().toISOString(),
  };
  faqStore = faqStore.map((f) => (f.id === id ? updated : f));
  return enrichFaq(updated);
}

export async function reorderFaq(id, direction) {
  await delay(90);
  const ordered = faqStore.slice().sort((a, b) => a.order - b.order);
  const index = ordered.findIndex((f) => f.id === id);
  if (index === -1) throw new Error('FAQ not found.');
  faqStore = reorderFaqItems(ordered, index, direction);
  return faqStore.map(enrichFaq);
}

export async function deleteFaq(id) {
  await delay(120);
  const exists = faqStore.some((f) => f.id === id);
  if (!exists) throw new Error('FAQ not found.');
  faqStore = faqStore
    .filter((f) => f.id !== id)
    .sort((a, b) => a.order - b.order)
    .map((f, idx) => ({ ...f, order: idx + 1 }));
  return { deleted: id };
}

export async function bulkUpdateFaqStatus(ids, status) {
  await delay(140);
  const idSet = new Set(ids);
  const nextStatus = status === 'draft' ? 'draft' : 'published';
  const now = new Date().toISOString();
  let updatedCount = 0;
  faqStore = faqStore.map((f) => {
    if (!idSet.has(f.id)) return f;
    updatedCount += 1;
    return { ...f, status: nextStatus, updatedAt: now };
  });
  return { updatedCount, status: nextStatus };
}

export async function bulkDeleteFaqs(ids) {
  await delay(140);
  const idSet = new Set(ids);
  const before = faqStore.length;
  faqStore = faqStore
    .filter((f) => !idSet.has(f.id))
    .sort((a, b) => a.order - b.order)
    .map((f, idx) => ({ ...f, order: idx + 1 }));
  return { deletedCount: before - faqStore.length };
}

export async function voteFaqHelpful(id, helpful = true) {
  await delay(60);
  const idx = faqStore.findIndex((f) => f.id === id);
  if (idx === -1) return null;
  const current = faqStore[idx];
  const updated = {
    ...current,
    helpfulYes: helpful ? (current.helpfulYes || 0) + 1 : current.helpfulYes || 0,
    helpfulNo: !helpful ? (current.helpfulNo || 0) + 1 : current.helpfulNo || 0,
  };
  faqStore = faqStore.map((f, i) => (i === idx ? updated : f));
  return enrichFaq(updated);
}
