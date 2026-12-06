import { useEffect, useRef, useState } from 'react';
import Form from 'react-bootstrap/Form';
import Breadcrumb from '../../components/ui/Breadcrumb';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Icon from '../../components/ui/Icon';
import { importProducts, listProducts } from '../../services/api/products';
import { listOrders } from '../../services/api/orders';
import { listCustomers } from '../../services/api/customers';
import { recordActivity } from '../../services/api/tools';
import {
  MAX_CSV_BYTES,
  SAMPLE_PRODUCTS_CSV,
  buildCsv,
  downloadTextFile,
  parseProductsCsv,
  todayStamp,
} from './toolsUtils';

async function fetchStoreCounts() {
  try {
    const [pRes, oRes, cRes] = await Promise.all([
      listProducts({ page: 1, pageSize: 1 }),
      listOrders({ page: 1, pageSize: 1 }),
      listCustomers(),
    ]);
    return {
      products: pRes?.meta?.total ?? 0,
      orders: oRes?.meta?.total ?? 0,
      customers: cRes?.meta?.total ?? 0,
    };
  } catch {
    return { products: 0, orders: 0, customers: 0 };
  }
}

export default function ImportExportPage() {
  const [counts, setCounts] = useState({ products: 0, orders: 0, customers: 0 });
  const [busyExport, setBusyExport] = useState('');
  const [notice, setNotice] = useState(null);

  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchStoreCounts().then((next) => {
      if (active) setCounts(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleExport = async (type) => {
    if (busyExport) return;
    setBusyExport(type);
    setNotice(null);
    const stamp = todayStamp();

    try {
      if (type === 'products') {
        const res = await listProducts({ page: 1, pageSize: 100 });
        const rows = res?.data || [];
        const csv = buildCsv(
          [
            { label: 'Name', key: 'name' },
            { label: 'SKU', get: (p) => p.variants?.[0]?.sku || '' },
            { label: 'Category', key: 'category' },
            { label: 'Price', get: (p) => p.variants?.[0]?.price ?? '' },
            { label: 'Sale Price', get: (p) => p.variants?.[0]?.salePrice ?? '' },
            {
              label: 'Stock',
              get: (p) => (p.variants || []).reduce((sum, v) => sum + (Number(v.stock) || 0), 0),
            },
            { label: 'Status', key: 'status' },
          ],
          rows,
        );
        downloadTextFile(`products-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
        recordActivity({
          section: 'Tools',
          action: 'Exported products CSV',
          details: `Downloaded ${rows.length} product(s).`,
        });
        setNotice({ tone: 'success', text: `Downloaded ${rows.length} products as CSV.` });
      } else if (type === 'orders') {
        const res = await listOrders({ page: 1, pageSize: 200 });
        const rows = res?.data || [];
        const csv = buildCsv(
          [
            { label: 'Order Number', key: 'number' },
            { label: 'Date', get: (o) => String(o.createdAt || '').slice(0, 10) },
            { label: 'Customer', get: (o) => o.customer?.name || '' },
            { label: 'Email', get: (o) => o.customer?.email || '' },
            { label: 'Status', key: 'status' },
            { label: 'Payment', key: 'paymentStatus' },
            { label: 'Total', get: (o) => o.amounts?.total ?? 0 },
          ],
          rows,
        );
        downloadTextFile(`orders-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
        recordActivity({
          section: 'Tools',
          action: 'Exported orders CSV',
          details: `Downloaded ${rows.length} order(s).`,
        });
        setNotice({ tone: 'success', text: `Downloaded ${rows.length} orders as CSV.` });
      } else if (type === 'customers') {
        const res = await listCustomers();
        const rows = res?.data || [];
        const csv = buildCsv(
          [
            { label: 'Name', key: 'name' },
            { label: 'Email', key: 'email' },
            { label: 'Phone', key: 'phone' },
            { label: 'Orders', key: 'ordersCount' },
            { label: 'Total Spent', key: 'totalSpent' },
            { label: 'Status', key: 'status' },
          ],
          rows,
        );
        downloadTextFile(`customers-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
        recordActivity({
          section: 'Tools',
          action: 'Exported customers CSV',
          details: `Downloaded ${rows.length} customer(s).`,
        });
        setNotice({ tone: 'success', text: `Downloaded ${rows.length} customers as CSV.` });
      }
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Unable to export data.' });
    } finally {
      setBusyExport('');
    }
  };

  const handleDownloadSample = () => {
    downloadTextFile('sample-products.csv', `\uFEFF${SAMPLE_PRODUCTS_CSV}`, 'text/csv;charset=utf-8');
  };

  const handleFileChange = async (event) => {
    const file = event.target.files?.[0];
    setNotice(null);
    setParsed(null);
    if (!file) {
      setFileName('');
      return;
    }
    if (file.size > MAX_CSV_BYTES) {
      setFileName('');
      setNotice({ tone: 'error', text: 'File is too large. Maximum supported CSV size is 2 MB.' });
      return;
    }
    try {
      const text = await file.text();
      setFileName(file.name);
      setParsed(parseProductsCsv(text));
    } catch {
      setFileName('');
      setNotice({ tone: 'error', text: 'Could not read that file. Please upload a valid CSV.' });
    }
  };

  const handleImport = async () => {
    if (!parsed?.validRows?.length || importing) return;
    setImporting(true);
    setNotice(null);
    try {
      const result = await importProducts(parsed.validRows);
      recordActivity({
        section: 'Products',
        action: 'Imported products from CSV',
        details: `Added ${result.imported} product(s) from ${fileName || 'CSV file'}.`,
      });
      setNotice({
        tone: 'success',
        text: `Imported ${result.imported} product(s) into your catalog.`,
      });
      setParsed(null);
      setFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setCounts(await fetchStoreCounts());
    } catch (err) {
      setNotice({ tone: 'error', text: err?.message || 'Import failed. Please check the CSV file.' });
    } finally {
      setImporting(false);
    }
  };

  const exportRows = [
    {
      id: 'products',
      title: 'Products',
      desc: `${counts.products} products with SKU, category, price, and stock`,
    },
    {
      id: 'orders',
      title: 'Orders',
      desc: `${counts.orders} orders with customer details, payment status, and totals`,
    },
    {
      id: 'customers',
      title: 'Customers',
      desc: `${counts.customers} customers with contact info and order summary`,
    },
  ];

  return (
    <div className="tw-flex tw-flex-col tw-gap-5">
      <header className="tw-flex tw-flex-wrap tw-items-end tw-justify-between tw-gap-3">
        <div>
          <Breadcrumb
            items={[
              { label: 'Dashboard', to: '/ecommerce' },
              { label: 'Tools' },
              { label: 'Import & Export' },
            ]}
          />
          <h1 className="tw-mt-2 tw-text-2xl tw-font-semibold">Import &amp; Export</h1>
          <p className="tw-mt-1 tw-text-sm tw-text-muted">
            Download store data as Excel-ready CSV files or upload products in bulk.
          </p>
        </div>
      </header>

      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={`tw-rounded-lg tw-p-3 tw-text-sm ${
            notice.tone === 'success'
              ? 'tw-bg-[var(--c-success-bg)] tw-text-[var(--c-success-ink)]'
              : 'tw-bg-[var(--c-danger-bg)] tw-text-[var(--c-danger-ink)]'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="tw-grid tw-grid-cols-1 tw-gap-5 lg:tw-grid-cols-2">
        <Card title="Export store data">
          <div className="tw-divide-y tw-divide-[var(--c-hair)]">
            {exportRows.map((item) => (
              <div
                key={item.id}
                className="tw-flex tw-flex-wrap tw-items-center tw-justify-between tw-gap-3 tw-py-3.5 first:tw-pt-0 last:tw-pb-0"
              >
                <div>
                  <div className="tw-text-sm tw-font-medium tw-text-ink">{item.title}</div>
                  <div className="tw-mt-0.5 tw-text-sm tw-text-muted">{item.desc}</div>
                </div>
                <Button
                  type="button"
                  variant="brandOutline"
                  disabled={busyExport === item.id}
                  onClick={() => handleExport(item.id)}
                >
                  <Icon name="download" size={15} />
                  {busyExport === item.id ? 'Exporting…' : 'Download CSV'}
                </Button>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Bulk import products (CSV)">
          <div className="tw-space-y-4">
            <p className="tw-m-0 tw-text-sm tw-text-muted">
              Upload a CSV file (up to 500 rows, max 2 MB) to add multiple products at once.
            </p>

            <div>
              <Button type="button" variant="ghost" onClick={handleDownloadSample}>
                <Icon name="download" size={15} /> Download sample CSV template
              </Button>
            </div>

            <Form.Group controlId="tools-csv-upload">
              <Form.Label className="tw-text-sm tw-font-medium">Choose CSV file</Form.Label>
              <Form.Control
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                onChange={handleFileChange}
                className="tw-bg-page tw-text-sm tw-text-ink tw-border-field"
              />
            </Form.Group>

            {parsed && (
              <div className="tw-space-y-2.5 tw-rounded-lg tw-border tw-border-solid tw-border-hair tw-bg-page tw-p-3.5 tw-text-sm">
                <div className="tw-font-medium tw-text-ink">
                  {parsed.validRows.length} product(s) ready to import from {fileName}
                </div>
                {parsed.truncated && (
                  <div className="tw-text-muted">
                    Only the first 500 rows are read per upload to keep the browser responsive.
                  </div>
                )}
                {parsed.errors.length > 0 && (
                  <ul className="tw-m-0 tw-list-disc tw-space-y-1 tw-pl-5 tw-text-[var(--c-danger-ink)]">
                    {parsed.errors.slice(0, 5).map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                    {parsed.errors.length > 5 && (
                      <li>And {parsed.errors.length - 5} more row issue(s).</li>
                    )}
                  </ul>
                )}
                <div className="tw-pt-1">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={parsed.validRows.length === 0 || importing}
                    onClick={handleImport}
                  >
                    {importing ? 'Importing…' : `Import ${parsed.validRows.length} product(s)`}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
