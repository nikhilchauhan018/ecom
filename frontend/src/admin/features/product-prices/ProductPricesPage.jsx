import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Card from '../../components/ui/Card';
import { formatMoney } from '../../utils/formatMoney';
import {
  bulkAdjustVariantPrices,
  getProductCategories,
  listProductPrices,
  updateVariantPrice,
} from '../../services/api/products';
import {
  calculateDiscountPercent,
  calculateMargin,
  exportPricesCsv,
  validateVariantPrice,
} from './priceUtils';

const DEFAULT_SUMMARY = {
  totalVariants: 0,
  onSaleCount: 0,
  averagePrice: 0,
  avgMarginPercent: 0,
};

function downloadCsv(rows) {
  const url = URL.createObjectURL(new Blob([exportPricesCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'product-prices.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export default function ProductPricesPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const category = params.get('category') || '';
  const discountFilter = params.get('discountFilter') || '';

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(DEFAULT_SUMMARY);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [savingIds, setSavingIds] = useState(new Set());
  const [bulkMode, setBulkMode] = useState('set_sale_percent');
  const [bulkPercent, setBulkPercent] = useState('10');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const refresh = useCallback(async () => {
    const result = await listProductPrices({ search, category, discountFilter });
    setRows(result.data);
    setSummary(result.summary);
    setSelected([]);
    setDrafts({});
  }, [search, category, discountFilter]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        await refresh();
      } catch (err) {
        if (active) setError(err?.message || 'Unable to load product prices.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    getProductCategories()
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, []);

  const setQuery = (key, value) => {
    setParams((current) => {
      if (value) current.set(key, value);
      else current.delete(key);
      return current;
    });
  };

  const getRowValues = (row) => {
    const draft = drafts[row.id];
    if (!draft) {
      return {
        cost: String(row.cost ?? 0),
        price: String(row.price ?? ''),
        salePrice: row.salePrice === null || row.salePrice === undefined ? '' : String(row.salePrice),
      };
    }
    return draft;
  };

  const updateDraftField = (row, field, value) => {
    setError('');
    setStatusMessage('');
    setDrafts((current) => {
      const base = current[row.id] || {
        cost: String(row.cost ?? 0),
        price: String(row.price ?? ''),
        salePrice: row.salePrice === null || row.salePrice === undefined ? '' : String(row.salePrice),
      };
      return {
        ...current,
        [row.id]: { ...base, [field]: value },
      };
    });
  };

  const resetRowDraft = (rowId) => {
    setDrafts((current) => {
      const next = { ...current };
      delete next[rowId];
      return next;
    });
  };

  const saveSingleRow = async (row) => {
    const values = getRowValues(row);
    const validationError = validateVariantPrice(values);
    if (validationError) {
      setError(`${row.sku}: ${validationError}`);
      return;
    }

    setError('');
    setStatusMessage('');
    setSavingIds((prev) => new Set(prev).add(row.id));
    try {
      await updateVariantPrice(row.productId, row.id, values);
      await refresh();
      setStatusMessage(`Updated pricing for ${row.productName} (${row.sku}).`);
    } catch (err) {
      setError(err?.message || 'Unable to update price.');
    } finally {
      setSavingIds((prev) => {
        const next = new Set(prev);
        next.delete(row.id);
        return next;
      });
    }
  };

  const dirtyRows = rows.filter((row) => Boolean(drafts[row.id]));

  const saveAllDirty = async () => {
    if (!dirtyRows.length) return;
    setError('');
    setStatusMessage('');

    for (const row of dirtyRows) {
      const validationError = validateVariantPrice(drafts[row.id]);
      if (validationError) {
        setError(`${row.sku}: ${validationError}`);
        return;
      }
    }

    setBulkBusy(true);
    try {
      for (const row of dirtyRows) {
        await updateVariantPrice(row.productId, row.id, drafts[row.id]);
      }
      const count = dirtyRows.length;
      await refresh();
      setStatusMessage(`Saved price changes for ${count} SKU${count === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err?.message || 'Unable to save all price updates.');
    } finally {
      setBulkBusy(false);
    }
  };

  const applyBulk = async () => {
    if (!selected.length) return;
    setError('');
    setStatusMessage('');
    setBulkBusy(true);
    try {
      const result = await bulkAdjustVariantPrices(selected, {
        mode: bulkMode,
        percent: bulkPercent,
      });
      await refresh();
      setStatusMessage(`Applied bulk price update to ${result.updated} SKU${result.updated === 1 ? '' : 's'}.`);
    } catch (err) {
      setError(err?.message || 'Unable to apply bulk price update.');
    } finally {
      setBulkBusy(false);
    }
  };

  const summaryCards = [
    ['Total SKUs', summary.totalVariants],
    ['On sale', summary.onSaleCount],
    ['Avg. selling price', formatMoney(summary.averagePrice)],
    ['Avg. margin', `${summary.avgMarginPercent}%`],
  ];

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <div className="tw-text-xs tw-uppercase tw-tracking-[0.12em]">
            <Link to="/ecommerce" className="link-brand">Dashboard</Link>
            <span className="tw-mx-2 tw-text-muted">/</span>
            <span className="tw-text-muted">Ecommerce</span>
          </div>
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Product prices</h1>
        </div>
        {dirtyRows.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={bulkBusy}
            onClick={saveAllDirty}
          >
            {bulkBusy ? 'Saving…' : `Save all changes (${dirtyRows.length})`}
          </button>
        )}
      </header>

      <div className="tw-grid tw-gap-4 sm:tw-grid-cols-2 lg:tw-grid-cols-4">
        {summaryCards.map(([label, value]) => (
          <Card title={label} key={label}>
            <strong className="tw-text-2xl tw-tabular-nums">{value}</strong>
          </Card>
        ))}
      </div>

      <Card>
        <div className="tw-flex tw-flex-wrap tw-gap-3">
          <label className="tw-flex-1 tw-min-w-[220px]">
            <span className="visually-hidden">Search products or SKUs</span>
            <input
              className="form-control tw-h-11"
              value={search}
              onChange={(event) => setQuery('search', event.target.value)}
              placeholder="Search product, variant, or SKU..."
            />
          </label>
          <select
            className="form-select tw-h-11 tw-max-w-[200px]"
            aria-label="Filter by category"
            value={category}
            onChange={(event) => setQuery('category', event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((item) => (
              <option key={item} value={item}>{item}</option>
            ))}
          </select>
          <select
            className="form-select tw-h-11 tw-max-w-[200px]"
            aria-label="Filter by pricing state"
            value={discountFilter}
            onChange={(event) => setQuery('discountFilter', event.target.value)}
          >
            <option value="">All pricing</option>
            <option value="on_sale">On sale</option>
            <option value="regular">Regular price only</option>
            <option value="low_margin">Low margin (&lt; 25%)</option>
          </select>
          <button
            type="button"
            className="btn btn-outline-secondary"
            onClick={() => downloadCsv(rows)}
            disabled={!rows.length}
          >
            Export CSV
          </button>
        </div>

        {selected.length > 0 && (
          <div className="tw-mt-4 tw-flex tw-flex-wrap tw-items-end tw-gap-3 tw-rounded-lg tw-bg-page tw-p-3">
            <label className="tw-text-xs tw-font-medium">
              Bulk action
              <select
                className="form-select tw-mt-1"
                value={bulkMode}
                onChange={(event) => setBulkMode(event.target.value)}
              >
                <option value="set_sale_percent">Set sale discount (%)</option>
                <option value="increase_price">Increase base price (%)</option>
                <option value="decrease_price">Decrease base price (%)</option>
                <option value="clear_sale">Clear sale price</option>
              </select>
            </label>
            {bulkMode !== 'clear_sale' && (
              <label className="tw-text-xs tw-font-medium tw-w-28">
                Percent %
                <input
                  type="number"
                  min="1"
                  max="94"
                  className="form-control tw-mt-1"
                  value={bulkPercent}
                  onChange={(event) => setBulkPercent(event.target.value)}
                />
              </label>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={bulkBusy}
              onClick={applyBulk}
            >
              {bulkBusy ? 'Applying…' : `Apply to ${selected.length} selected`}
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="tw-mt-4 tw-rounded-lg tw-bg-[var(--c-danger-bg)] tw-p-3.5 tw-text-sm tw-text-[var(--c-danger-ink)]">
            {error}
          </div>
        )}
        {statusMessage && (
          <div role="status" className="tw-mt-4 tw-rounded-lg tw-bg-[var(--c-success-bg)] tw-p-3.5 tw-text-sm tw-text-[var(--c-success-ink)]">
            {statusMessage}
          </div>
        )}

        {loading ? (
          <div role="status" aria-label="Loading prices" className="tw-mt-5 tw-h-48 tw-animate-pulse tw-rounded tw-bg-page" />
        ) : (
          <div className="tw-overflow-x-auto">
            <table className="admin-table tw-mt-5 tw-min-w-[1050px]">
              <caption className="visually-hidden">Editable product and variant prices</caption>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all price rows"
                      checked={rows.length > 0 && selected.length === rows.length}
                      onChange={(event) => setSelected(event.target.checked ? rows.map((row) => row.id) : [])}
                    />
                  </th>
                  {['Product & Variant', 'SKU', 'Cost', 'Base price', 'Sale price', 'Discount', 'Margin', 'Action'].map((heading) => (
                    <th scope="col" key={heading} className="tw-text-xs tw-uppercase tw-text-muted">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const values = getRowValues(row);
                  const isDirty = Boolean(drafts[row.id]);
                  const isSaving = savingIds.has(row.id);
                  const discountPct = calculateDiscountPercent(values.price, values.salePrice);
                  const { marginPercent } = calculateMargin(values.price, values.cost, values.salePrice);

                  return (
                    <tr key={row.id} className={isDirty ? 'tw-bg-[var(--c-page)]' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.sku}`}
                          checked={selected.includes(row.id)}
                          onChange={() =>
                            setSelected((current) =>
                              current.includes(row.id)
                                ? current.filter((item) => item !== row.id)
                                : [...current, row.id],
                            )
                          }
                        />
                      </td>
                      <td>
                        <div className="tw-font-medium">
                          <Link to={`/ecommerce/products/${row.productId}/edit`} className="link-brand">
                            {row.productName}
                          </Link>
                        </div>
                        <div className="tw-text-xs tw-text-muted">
                          {row.variantLabel} · {row.category}
                        </div>
                      </td>
                      <td className="tw-text-xs tw-text-muted tw-tabular-nums">{row.sku}</td>
                      <td className="tw-w-28">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          aria-label={`Cost for ${row.sku}`}
                          className="form-control form-control-sm tw-tabular-nums"
                          value={values.cost}
                          onChange={(event) => updateDraftField(row, 'cost', event.target.value)}
                        />
                      </td>
                      <td className="tw-w-32">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          aria-label={`Base price for ${row.sku}`}
                          className="form-control form-control-sm tw-tabular-nums"
                          value={values.price}
                          onChange={(event) => updateDraftField(row, 'price', event.target.value)}
                        />
                      </td>
                      <td className="tw-w-32">
                        <input
                          type="number"
                          min="0"
                          step="1"
                          placeholder="None"
                          aria-label={`Sale price for ${row.sku}`}
                          className="form-control form-control-sm tw-tabular-nums"
                          value={values.salePrice}
                          onChange={(event) => updateDraftField(row, 'salePrice', event.target.value)}
                        />
                      </td>
                      <td className="tw-tabular-nums">
                        {discountPct > 0 ? (
                          <span className="status-pill status-in_stock">-{discountPct}%</span>
                        ) : (
                          <span className="tw-text-xs tw-text-muted">—</span>
                        )}
                      </td>
                      <td className="tw-tabular-nums">
                        <span className={marginPercent < 25 ? 'tw-font-semibold tw-text-[var(--c-danger-ink)]' : 'tw-text-sm'}>
                          {marginPercent}%
                        </span>
                      </td>
                      <td>
                        <div className="tw-flex tw-items-center tw-gap-2">
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={!isDirty || isSaving}
                            onClick={() => saveSingleRow(row)}
                          >
                            {isSaving ? 'Saving…' : 'Save'}
                          </button>
                          {isDirty && (
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              onClick={() => resetRowDraft(row.id)}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!rows.length && <p className="tw-py-8 tw-text-center tw-text-muted">No product prices match your filters.</p>}
          </div>
        )}
      </Card>
    </div>
  );
}
