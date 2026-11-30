'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, PaymentMode, formatINR } from '@erp/shared';
import {
  Ban,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Pencil,
  Plus,
  QrCode,
  Search,
  Trash2,
} from 'lucide-react';
import { apiRequest, ApiError, getAccessToken } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';
import { DateRangeCalendar } from '@/components/ui/date-range-calendar';

export default function FinanceInvoicesPage() {
  const { can } = useAuth();
  const canGenerate = can(PERMISSIONS.INVOICES_GENERATE);
  const canEdit = can(PERMISSIONS.INVOICES_EDIT);

  const [activeTab, setActiveTab] = useState<'manage' | 'register'>('manage');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [register, setRegister] = useState<any>(null);
  const [dealers, setDealers] = useState<any[]>([]);
  const [itemsCatalog, setItemsCatalog] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create Invoice Modal
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [createForm, setCreateForm] = useState({
    dealerId: '',
    dueDate: '',
    discountPercent: '0',
    paymentTerms: 'Net 30 Days',
    notes: '',
    initialPaidAmount: '',
    initialPaymentMode: PaymentMode.UPI,
    initialTransactionRef: '',
    lines: [{ itemId: '', quantity: '1', unitRate: '0', taxRate: '18' }],
  });

  // View/Edit Invoice Modal
  const [editingInv, setEditingInv] = useState<any | null>(null);
  const [qrInfo, setQrInfo] = useState<any | null>(null);
  const [editForm, setEditForm] = useState({
    totalAmountOverride: '',
    newPaidAmount: '',
    paymentMode: PaymentMode.UPI,
    paymentDate: new Date().toISOString().slice(0, 10),
    transactionRef: '',
    dueDate: '',
    paymentTerms: '',
    notes: '',
    revisionReason: '',
  });
  const [voidModalInv, setVoidModalInv] = useState<any | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '50',
        ...(search ? { search } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      });
      const regQs = new URLSearchParams({
        ...(search ? { search } : {}),
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      });
      const [invRes, regRes, dlrRes, itemRes] = await Promise.all([
        apiRequest<{ data: any[] }>(`/finance/invoices?${qs}`),
        apiRequest(`/reports/sales-register?${regQs}`).catch(() => null),
        canGenerate ? apiRequest<{ data: any[] }>('/dealers?limit=100').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        canGenerate ? apiRequest<{ data: any[] }>('/inventory/items?limit=100').catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);
      setInvoices(invRes.data || []);
      setRegister(regRes);
      setDealers(dlrRes.data || []);
      setItemsCatalog(itemRes.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load invoices.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, dateFrom, dateTo, canGenerate]);

  useEffect(() => {
    void load();
  }, [load]);

  const openBillPdf = async (invoiceId: string) => {
    try {
      const res = await apiRequest<{ url: string }>(`/documents/invoices/${invoiceId}/pdf`);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open PDF.');
    }
  };

  const openManageModal = async (invoiceId: string) => {
    setError(null);
    setFeedback(null);
    try {
      const [detail, qr] = await Promise.all([
        apiRequest<any>(`/finance/invoices/${invoiceId}`),
        apiRequest<any>(`/finance/invoices/${invoiceId}/qr`).catch(() => null),
      ]);
      setEditingInv(detail);
      setQrInfo(qr);
      setEditForm({
        totalAmountOverride: Number(detail.totalAmount || 0).toFixed(2),
        newPaidAmount: Number(detail.paidAmount || 0).toFixed(2),
        paymentMode: PaymentMode.UPI,
        paymentDate: new Date().toISOString().slice(0, 10),
        transactionRef: '',
        dueDate: detail.dueDate ? new Date(detail.dueDate).toISOString().slice(0, 10) : '',
        paymentTerms: detail.paymentTerms || '',
        notes: detail.notes || '',
        revisionReason: '',
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load invoice details.');
    }
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const validLines = createForm.lines.filter((l) => l.itemId && Number(l.quantity) > 0);
      if (!createForm.dealerId || validLines.length === 0) {
        setError('Select a dealer and at least one invoice item.');
        setSaving(false);
        return;
      }
      const initialPaidNum = Number(createForm.initialPaidAmount || 0);
      await apiRequest('/finance/invoices', {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          dealerId: createForm.dealerId,
          ...(createForm.dueDate ? { dueDate: createForm.dueDate } : {}),
          discountPercent: Number(createForm.discountPercent || 0),
          paymentTerms: createForm.paymentTerms || null,
          notes: createForm.notes || null,
          ...(initialPaidNum > 0
            ? {
              initialPayment: {
                amount: initialPaidNum.toFixed(2),
                paymentMode: createForm.initialPaymentMode,
                transactionRef: createForm.initialTransactionRef || null,
              },
            }
            : {}),
          items: validLines.map((l) => ({
            itemId: l.itemId,
            quantity: String(Number(l.quantity)),
            unitRate: Number(l.unitRate || 0).toFixed(2),
            taxRate: Number(l.taxRate || 0),
          })),
        }),
      });
      setShowCreate(false);
      setFeedback('Sales Invoice generated and posted to dealer ledger.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEditInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInv) return;
    setError(null);
    setSaving(true);
    try {
      const oldTotal = Number(editingInv.totalAmount || 0).toFixed(2);
      const oldPaid = Number(editingInv.paidAmount || 0).toFixed(2);
      const newTotal = Number(editForm.totalAmountOverride || 0).toFixed(2);
      const newPaid = Number(editForm.newPaidAmount || 0).toFixed(2);

      const payload: any = {
        dueDate: editForm.dueDate || undefined,
        paymentTerms: editForm.paymentTerms || null,
        notes: editForm.notes || null,
        revisionReason: editForm.revisionReason.trim(),
      };
      if (newTotal !== oldTotal) {
        payload.totalAmountOverride = newTotal;
      }
      if (newPaid !== oldPaid) {
        payload.paidAmountAdjustment = {
          newPaidAmount: newPaid,
          paymentMode: editForm.paymentMode,
          paymentDate: editForm.paymentDate,
          transactionRef: editForm.transactionRef || null,
        };
      }

      const updated = await apiRequest<any>(`/finance/invoices/${editingInv.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setFeedback(`Invoice ${updated.invoiceNumber} updated (Revision #${updated.revisionNumber}). Audit trail & QR updated.`);
      await openManageModal(editingInv.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update invoice.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async (inv: any) => {
    setError(null);
    try {
      await apiRequest(`/finance/invoices/${inv.id}/finalize`, { method: 'POST' });
      setFeedback(`Invoice ${inv.invoiceNumber} finalized.`);
      await openManageModal(inv.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to finalize invoice.');
    }
  };

  const handleVoidConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidModalInv || voidReason.trim().length < 3) return;
    setError(null);
    try {
      await apiRequest(`/finance/invoices/${voidModalInv.id}/void`, {
        method: 'POST',
        body: JSON.stringify({ reason: voidReason.trim() }),
      });
      setFeedback(`Invoice ${voidModalInv.invoiceNumber} cancelled/voided. QR payment disabled.`);
      setVoidModalInv(null);
      setVoidReason('');
      if (editingInv?.id === voidModalInv.id) setEditingInv(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel invoice.');
    }
  };

  const exportRegister = async (format: 'pdf' | 'xlsx') => {
    const qs = new URLSearchParams({
      format,
      ...(dateFrom ? { dateFrom } : {}),
      ...(dateTo ? { dateTo } : {}),
    });
    const token = getAccessToken();
    const res = await fetch(`/api/v1/reports/sales-register/export?${qs}`, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-register.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const paymentStatusBadge = (inv: any) => {
    if (inv.status === 'VOID') return <Badge variant="danger">CANCELLED</Badge>;
    if (inv.status === 'PAID') return <Badge variant="success">PAID</Badge>;
    if (inv.status === 'PARTIALLY_PAID') return <Badge variant="warning">PARTIALLY PAID</Badge>;
    if (inv.status === 'OVERDUE') return <Badge variant="danger">OVERDUE / CREDIT</Badge>;
    return <Badge variant="info">CREDIT / UNPAID</Badge>;
  };

  const calcCreateTotals = () => {
    let sub = 0;
    let tax = 0;
    const discPct = Number(createForm.discountPercent || 0);
    for (const l of createForm.lines) {
      const gross = Number(l.quantity || 0) * Number(l.unitRate || 0);
      const disc = (gross * discPct) / 100;
      const taxable = gross - disc;
      const lineTax = (taxable * Number(l.taxRate || 0)) / 100;
      sub += gross;
      tax += lineTax;
    }
    const discAmt = (sub * discPct) / 100;
    const grand = sub - discAmt + tax;
    const paid = Number(createForm.initialPaidAmount || 0);
    return { sub, discAmt, tax, grand, balance: Math.max(0, grand - paid) };
  };

  const createTotals = calcCreateTotals();

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-[#1b2a4a]">
            Invoice Management &amp; Sales Register
          </h2>
          <InfoTip
            text="Generate, view, and revise invoices with editable payment entries, bank details, and dynamic UPI QR codes. All edits preserve an immutable audit trail."
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('manage')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${activeTab === 'manage' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              Invoices ({invoices.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('register')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${activeTab === 'register' ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              GST Sales Register
            </button>
          </div>
          {canGenerate && (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <Plus className="h-3.5 w-3.5" /> Generate Invoice
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => exportRegister('xlsx')}>
            <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
          </Button>
          <Button size="sm" variant="outline" onClick={() => exportRegister('pdf')}>
            <Download className="h-3.5 w-3.5" /> Register PDF
          </Button>
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {feedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>}

      {activeTab === 'manage' ? (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <CardTitle>Sales Invoices ({invoices.length})</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <DateRangeCalendar
                dateFrom={dateFrom}
                dateTo={dateTo}
                onChange={(from, to) => {
                  setDateFrom(from);
                  setDateTo(to);
                }}
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="">All Statuses</option>
                <option value="ISSUED">Credit / Unpaid</option>
                <option value="PARTIALLY_PAID">Partially Paid</option>
                <option value="PAID">Paid</option>
                <option value="OVERDUE">Overdue</option>
                <option value="VOID">Cancelled / Void</option>
              </select>
              <div className="relative w-56">
                <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search invoice or dealer..."
                  className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                />
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Invoice No</th>
                    <th className="px-4 py-3">Dealer</th>
                    <th className="px-4 py-3">Date / Due</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Balance / Credit</th>
                    <th className="px-4 py-3">Payment Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr><td colSpan={8} className="p-8 text-center text-slate-500">Loading invoices...</td></tr>
                  ) : invoices.length === 0 ? (
                    <tr><td colSpan={8} className="p-8 text-center text-slate-500">No invoices found.</td></tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</span>
                            {inv.isFinalized && <span title="Finalized"><Lock className="h-3 w-3 text-slate-400" /></span>}
                            {inv.revisionNumber > 1 && <Badge variant="info">Rev {inv.revisionNumber}</Badge>}
                          </div>
                          {inv.order?.orderNumber && (
                            <p className="text-[11px] text-slate-500">Order: {inv.order.orderNumber}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{inv.dealer?.businessName}</p>
                          <p className="text-xs text-slate-500">{inv.dealer?.dealerCode}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          <p>{new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</p>
                          <p className="text-slate-400">Due: {new Date(inv.dueDate).toLocaleDateString('en-IN')}</p>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatINR(inv.totalAmount)}</td>
                        <td className="px-4 py-3 text-right font-medium text-emerald-700">{formatINR(inv.paidAmount)}</td>
                        <td className="px-4 py-3 text-right font-semibold text-amber-700">{formatINR(inv.outstandingAmount)}</td>
                        <td className="px-4 py-3">{paymentStatusBadge(inv)}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => void openManageModal(inv.id)}>
                              {canEdit ? <Pencil className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
                              {canEdit ? 'Manage / Edit' : 'View / QR'}
                            </Button>
                            <Button size="sm" onClick={() => void openBillPdf(inv.id)}>
                              <Download className="h-3.5 w-3.5" /> PDF
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
            <span><strong className="text-[#1b2a4a]">HSN:</strong> Harmonized System of Nomenclature (Product Tax Code)</span>
            <span><strong className="text-[#1b2a4a]">CGST:</strong> Central GST (Intra-State)</span>
            <span><strong className="text-[#1b2a4a]">SGST:</strong> State GST (Intra-State)</span>
            <span><strong className="text-[#1b2a4a]">IGST:</strong> Inter-State GST (Outside Home State)</span>
          </div>

          <Card>
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <CardTitle>Bills &amp; Tax Register ({register?.grandTotal?.invoiceCount || 0} invoices)</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <DateRangeCalendar
                  dateFrom={dateFrom}
                  dateTo={dateTo}
                  onChange={(from, to) => {
                    setDateFrom(from);
                    setDateTo(to);
                  }}
                />
                <div className="relative w-60">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search invoice or customer..."
                    className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-3 text-xs"
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-[#1b2a4a] text-white">
                      <th className="border border-slate-600 px-2 py-2 text-center">Sr</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">Sale Type</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">Invoice No</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">Date</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">Customer</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">Product Name</th>
                      <th className="border border-slate-600 px-2 py-2 text-left">HSN Code</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Qty</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Rate</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Taxable</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">CGST %</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">CGST</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">SGST %</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">SGST</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">IGST %</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">IGST</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Item Total</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Grand Total</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Paid</th>
                      <th className="border border-slate-600 px-2 py-2 text-center">Payment Type</th>
                      <th className="border border-slate-600 px-2 py-2 text-right">Outstanding</th>
                      <th className="border border-slate-600 px-2 py-2 text-center">Status</th>
                      <th className="border border-slate-600 px-2 py-2 text-center">Bill</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan={23} className="p-8 text-center text-slate-500">Loading sales register...</td></tr>
                    ) : !register?.rows?.length ? (
                      <tr><td colSpan={23} className="p-8 text-center text-slate-500">No invoices issued yet.</td></tr>
                    ) : (
                      <>
                        {register.rows.map((row: any, rIdx: number) => {
                          const span = Math.max(1, row.lines.length);
                          const bg = rIdx % 2 === 1 ? 'bg-[#eef3f8]' : 'bg-white';
                          return row.lines.map((l: any, lIdx: number) => (
                            <tr key={`${row.invoiceId}-${lIdx}`} className={bg}>
                              {lIdx === 0 && (
                                <>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-center">{row.sr}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5">{row.saleType}</td>
                                  <td rowSpan={span} className="whitespace-nowrap border border-slate-300 px-2 py-1.5 font-mono font-semibold">{row.invoiceNo}</td>
                                  <td rowSpan={span} className="whitespace-nowrap border border-slate-300 px-2 py-1.5">{row.date}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5">{row.customer}</td>
                                </>
                              )}
                              <td className="border border-slate-300 px-2 py-1.5">{l.productName}</td>
                              <td className="border border-slate-300 px-2 py-1.5 font-mono">{l.hsn}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.qty}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.rate}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.taxable}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.cgstPct}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.cgst}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.sgstPct}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.sgst}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.igstPct}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right">{l.igst}</td>
                              <td className="border border-slate-300 px-2 py-1.5 text-right font-medium">{l.itemTotal}</td>
                              {lIdx === 0 && (
                                <>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-right font-semibold">{row.grandTotal}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-right">{row.paid}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-center">{row.paymentType}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-right">{row.outstanding}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-center font-semibold">{row.status}</td>
                                  <td rowSpan={span} className="border border-slate-300 px-2 py-1.5 text-center">
                                    <button
                                      onClick={() => openBillPdf(row.invoiceId)}
                                      className="rounded bg-[#1b2a4a] px-2 py-1 text-[10px] font-medium text-white hover:bg-slate-700"
                                    >
                                      PDF
                                    </button>
                                  </td>
                                </>
                              )}
                            </tr>
                          ));
                        })}
                        <tr className="bg-[#dbe6f4] font-bold text-slate-950">
                          <td colSpan={9} className="border border-slate-400 px-2 py-2">
                            GRAND TOTAL - {register.grandTotal.invoiceCount} invoice(s)
                          </td>
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.taxable}</td>
                          <td className="border border-slate-400 px-2 py-2" />
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.cgst}</td>
                          <td className="border border-slate-400 px-2 py-2" />
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.sgst}</td>
                          <td className="border border-slate-400 px-2 py-2" />
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.igst}</td>
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.itemTotal}</td>
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.grandTotal}</td>
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.paid}</td>
                          <td className="border border-slate-400 px-2 py-2" />
                          <td className="border border-slate-400 px-2 py-2 text-right">{register.grandTotal.outstanding}</td>
                          <td colSpan={2} className="border border-slate-400 px-2 py-2" />
                        </tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      {/* Generate New Invoice Modal (Owner & Accountant) */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <CardHeader>
              <CardTitle>Generate Sales Invoice</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateInvoice} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Dealer / Customer *</label>
                    <select
                      required
                      value={createForm.dealerId}
                      onChange={(e) => setCreateForm({ ...createForm, dealerId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="">Select Dealer</option>
                      {dealers.map((d) => (
                        <option key={d.id} value={d.id}>{d.businessName} ({d.dealerCode})</option>
                      ))}
                    </select>
                  </div>
                  <Input
                    label="Due Date"
                    type="date"
                    value={createForm.dueDate}
                    onChange={(e) => setCreateForm({ ...createForm, dueDate: e.target.value })}
                  />
                  <Input
                    label="Discount (%)"
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    value={createForm.discountPercent}
                    onChange={(e) => setCreateForm({ ...createForm, discountPercent: e.target.value })}
                  />
                </div>

                {/* Line Items */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase text-slate-600">Invoice Items</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setCreateForm((prev) => ({
                          ...prev,
                          lines: [...prev.lines, { itemId: '', quantity: '1', unitRate: '0', taxRate: '18' }],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Line
                    </Button>
                  </div>

                  {createForm.lines.map((line, idx) => (
                    <div key={idx} className="grid gap-2 sm:grid-cols-12 items-end">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-medium text-slate-600">Item</label>
                        <select
                          required
                          value={line.itemId}
                          onChange={(e) => {
                            const selected = itemsCatalog.find((it) => it.id === e.target.value);
                            setCreateForm((prev) => {
                              const next = [...prev.lines];
                              next[idx] = {
                                ...next[idx],
                                itemId: e.target.value,
                                unitRate: selected ? Number(selected.standardSellPrice || selected.standardCost || 0).toFixed(2) : next[idx].unitRate,
                                taxRate: selected ? String(Number(selected.defaultTaxRate || 0)) : next[idx].taxRate,
                              };
                              return { ...prev, lines: next };
                            });
                          }}
                          className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="">Select product...</option>
                          {itemsCatalog.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.name} {it.sku ? `(${it.sku})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Qty"
                          type="number"
                          step="any"
                          min="0.0001"
                          required
                          value={line.quantity}
                          onChange={(e) =>
                            setCreateForm((prev) => {
                              const next = [...prev.lines];
                              next[idx] = { ...next[idx], quantity: e.target.value };
                              return { ...prev, lines: next };
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Rate (₹)"
                          type="number"
                          step="0.01"
                          min="0"
                          required
                          value={line.unitRate}
                          onChange={(e) =>
                            setCreateForm((prev) => {
                              const next = [...prev.lines];
                              next[idx] = { ...next[idx], unitRate: e.target.value };
                              return { ...prev, lines: next };
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="GST %"
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={line.taxRate}
                          onChange={(e) =>
                            setCreateForm((prev) => {
                              const next = [...prev.lines];
                              next[idx] = { ...next[idx], taxRate: e.target.value };
                              return { ...prev, lines: next };
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {createForm.lines.length > 1 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setCreateForm((prev) => ({
                                ...prev,
                                lines: prev.lines.filter((_, i) => i !== idx),
                              }))
                            }
                          >
                            <Trash2 className="h-4 w-4 text-red-500" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Optional Initial Payment */}
                <div className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
                  <Input
                    label="Initial Amount Paid (Optional)"
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={createForm.initialPaidAmount}
                    onChange={(e) => setCreateForm({ ...createForm, initialPaidAmount: e.target.value })}
                  />
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Payment Mode</label>
                    <select
                      value={createForm.initialPaymentMode}
                      onChange={(e) => setCreateForm({ ...createForm, initialPaymentMode: e.target.value as PaymentMode })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {Object.values(PaymentMode).map((m) => (
                        <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>
                      ))}
                    </select>
                  </div>
                  <Input
                    label="Payment Ref / UTR"
                    placeholder="Optional UTR / Cheque No"
                    value={createForm.initialTransactionRef}
                    onChange={(e) => setCreateForm({ ...createForm, initialTransactionRef: e.target.value })}
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Payment Terms"
                    value={createForm.paymentTerms}
                    onChange={(e) => setCreateForm({ ...createForm, paymentTerms: e.target.value })}
                  />
                  <Input
                    label="Notes"
                    value={createForm.notes}
                    onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
                  <span>Subtotal: <strong>{formatINR(createTotals.sub)}</strong></span>
                  <span>GST: <strong>{formatINR(createTotals.tax)}</strong></span>
                  <span>Total: <strong className="text-emerald-300">{formatINR(createTotals.grand)}</strong></span>
                  <span>Balance / Credit: <strong className="text-amber-300">{formatINR(createTotals.balance)}</strong></span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit" loading={saving}>Generate Invoice</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Manage / Edit Invoice, Payment Details, Dynamic QR & Audit History Modal */}
      {editingInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-4xl max-h-[92vh] overflow-y-auto">
            <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle>Invoice {editingInv.invoiceNumber}</CardTitle>
                  {paymentStatusBadge(editingInv)}
                  {editingInv.isFinalized && <Badge variant="default"><Lock className="mr-1 h-3 w-3" /> Finalized</Badge>}
                  <Badge variant="info">Rev #{editingInv.revisionNumber || 1}</Badge>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {editingInv.dealer?.businessName} ({editingInv.dealer?.dealerCode}) • Issued {new Date(editingInv.invoiceDate).toLocaleDateString('en-IN')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void openBillPdf(editingInv.id)}>
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </Button>
                {canEdit && !editingInv.isFinalized && editingInv.status !== 'VOID' && (
                  <Button size="sm" variant="secondary" onClick={() => void handleFinalize(editingInv)}>
                    <CheckCircle2 className="h-3.5 w-3.5" /> Finalize
                  </Button>
                )}
                {canEdit && editingInv.status !== 'VOID' && Number(editingInv.paidAmount) === 0 && (
                  <Button size="sm" variant="danger" onClick={() => { setVoidModalInv(editingInv); setVoidReason(''); }}>
                    <Ban className="h-3.5 w-3.5" /> Cancel / Void
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Summary Strip + Dynamic UPI QR */}
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="grid grid-cols-2 gap-3 lg:col-span-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Total Invoice Amount</p>
                    <p className="mt-1 text-lg font-bold text-slate-900">{formatINR(editingInv.totalAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                    <p className="text-xs text-emerald-700">Amount Paid</p>
                    <p className="mt-1 text-lg font-bold text-emerald-800">{formatINR(editingInv.paidAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <p className="text-xs text-amber-700">Remaining Balance</p>
                    <p className="mt-1 text-lg font-bold text-amber-800">{formatINR(editingInv.outstandingAmount)}</p>
                  </div>
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3">
                    <p className="text-xs text-indigo-700">Credit Amount</p>
                    <p className="mt-1 text-lg font-bold text-indigo-800">{formatINR(editingInv.creditAmount ?? editingInv.outstandingAmount)}</p>
                  </div>
                </div>

                {/* Live Dynamic UPI QR Preview */}
                <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-3 text-center">
                  <p className="text-xs font-semibold text-slate-700">Dynamic UPI Payment QR</p>
                  {qrInfo?.enabled && qrInfo.qrDataUrl ? (
                    <>
                      <img src={qrInfo.qrDataUrl} alt="UPI Payment QR" className="mt-2 h-28 w-28" />
                      <p className="mt-1 text-xs font-bold text-slate-900">Pay {formatINR(qrInfo.payableAmount)}</p>
                      <p className="text-[11px] text-slate-500">{qrInfo.upiId}</p>
                    </>
                  ) : (
                    <p className="mt-3 text-xs text-slate-500">
                      {qrInfo?.disabledReason || 'QR code not available.'}
                    </p>
                  )}
                </div>
              </div>

              {/* Editable Payment & Total Form (Owner & Accountant) */}
              {canEdit && editingInv.status !== 'VOID' && (
                <form onSubmit={handleSaveEditInvoice} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Edit Payment Details &amp; Invoice Totals (Audit-Logged)
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      label="Total Invoice Amount (₹)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editForm.totalAmountOverride}
                      onChange={(e) => setEditForm({ ...editForm, totalAmountOverride: e.target.value })}
                      hint={editingInv.isFinalized ? 'Finalized: only Owner can change total' : 'Editable before finalization'}
                    />
                    <Input
                      label="Amount Paid (₹)"
                      type="number"
                      step="0.01"
                      min="0"
                      value={editForm.newPaidAmount}
                      onChange={(e) => setEditForm({ ...editForm, newPaidAmount: e.target.value })}
                      hint={`Remaining: ${formatINR(Math.max(0, Number(editForm.totalAmountOverride || 0) - Number(editForm.newPaidAmount || 0)))}`}
                    />
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Payment Method</label>
                      <select
                        value={editForm.paymentMode}
                        onChange={(e) => setEditForm({ ...editForm, paymentMode: e.target.value as PaymentMode })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {Object.values(PaymentMode).map((m) => (
                          <option key={m} value={m}>{m.replace(/_/g, ' ')}</option>
                        ))}
                      </select>
                    </div>
                    <Input
                      label="Payment Date"
                      type="date"
                      value={editForm.paymentDate}
                      onChange={(e) => setEditForm({ ...editForm, paymentDate: e.target.value })}
                    />
                    <Input
                      label="Transaction Ref / UTR"
                      placeholder="Optional UTR / Cheque No"
                      value={editForm.transactionRef}
                      onChange={(e) => setEditForm({ ...editForm, transactionRef: e.target.value })}
                    />
                    <Input
                      label="Due Date"
                      type="date"
                      value={editForm.dueDate}
                      onChange={(e) => setEditForm({ ...editForm, dueDate: e.target.value })}
                    />
                    <div className="sm:col-span-3">
                      <Input
                        label="Audit / Revision Reason"
                        required
                        placeholder="e.g. Received partial UPI payment / Corrected invoice total before finalization"
                        value={editForm.revisionReason}
                        onChange={(e) => setEditForm({ ...editForm, revisionReason: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button type="submit" loading={saving}>Save Changes &amp; Update Ledger</Button>
                  </div>
                </form>
              )}

              {/* Payment History */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Payment History</p>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600">
                      <tr>
                        <th className="px-3 py-2">Receipt No</th>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Reference</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {!editingInv.allocations?.length ? (
                        <tr><td colSpan={6} className="p-4 text-center text-slate-400">No payments recorded against this invoice yet.</td></tr>
                      ) : (
                        editingInv.allocations.map((al: any) => (
                          <tr key={al.id}>
                            <td className="px-3 py-2 font-mono font-semibold">{al.payment?.receiptNumber || '-'}</td>
                            <td className="px-3 py-2">{al.payment?.paymentDate ? new Date(al.payment.paymentDate).toLocaleDateString('en-IN') : '-'}</td>
                            <td className="px-3 py-2">{al.payment?.paymentMode?.replace(/_/g, ' ') || '-'}</td>
                            <td className="px-3 py-2 font-mono">{al.payment?.transactionRef || '-'}</td>
                            <td className="px-3 py-2 text-right font-semibold text-emerald-700">{formatINR(al.allocatedAmount)}</td>
                            <td className="px-3 py-2"><Badge variant={al.payment?.verificationStatus === 'VERIFIED' ? 'success' : 'warning'}>{al.payment?.verificationStatus || 'VERIFIED'}</Badge></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Revision / Audit Trail */}
              {editingInv.revisions?.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Revision &amp; Audit History</p>
                  <div className="space-y-1.5">
                    {editingInv.revisions.map((rev: any) => (
                      <div key={rev.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-800">
                            Rev #{rev.revisionNumber} — {rev.revisedByName || 'Authorized User'}
                          </span>
                          <span className="text-slate-500">{new Date(rev.createdAt).toLocaleString('en-IN')}</span>
                        </div>
                        <p className="mt-0.5 text-slate-600">{rev.reason}</p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Total: {formatINR(rev.beforeSnapshot?.totalAmount)} → {formatINR(rev.afterSnapshot?.totalAmount)} | Paid: {formatINR(rev.beforeSnapshot?.paidAmount)} → {formatINR(rev.afterSnapshot?.paidAmount)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setEditingInv(null)}>Close</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Cancel / Void Invoice Confirmation Modal */}
      {voidModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Cancel / Void Invoice {voidModalInv.invoiceNumber}</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleVoidConfirm} className="space-y-4">
                <p className="text-xs text-slate-600">
                  Voiding this invoice will reverse its outstanding balance in the dealer ledger and immediately disable UPI QR payments.
                </p>
                <Input
                  label="Cancellation Reason"
                  required
                  placeholder="Enter reason for cancelling invoice..."
                  value={voidReason}
                  onChange={(e) => setVoidReason(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setVoidModalInv(null)}>Keep Invoice</Button>
                  <Button type="submit" variant="danger">Confirm Void</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
