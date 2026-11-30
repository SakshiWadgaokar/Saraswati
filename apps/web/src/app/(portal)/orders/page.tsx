'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, formatINR } from '@erp/shared';
import { Check, Download, Eye, FileText, Search, Truck, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

export default function OrdersAdminPage() {
  const { can } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailOrder, setDetailOrder] = useState<any | null>(null);
  const [rejectModalOrder, setRejectModalOrder] = useState<any | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [dispatchModalOrder, setDispatchModalOrder] = useState<any | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        limit: '50',
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
      });
      const [ordRes, locRes] = await Promise.all([
        apiRequest<{ data: any[] }>(`/orders?${qs}`),
        apiRequest<any[]>('/inventory/locations').catch(() => []),
      ]);
      setOrders(ordRes.data);
      setLocations(locRes);
      setSelectedLocation((prev) => prev || locRes[0]?.id || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load orders.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const openInvoicePdf = async (invoiceId: string) => {
    try {
      const res = await apiRequest<{ url: string }>(`/documents/invoices/${invoiceId}/pdf`);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open invoice PDF.');
    }
  };

  const approveOrder = async (order: any) => {
    setFeedback(null);
    setError(null);
    if (!selectedLocation) return;
    setBusyId(order.id);
    try {
      await apiRequest<any>(`/orders/${order.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          sourceLocationId: selectedLocation,
          overrideCreditLimit: Boolean(order.creditLimitExceeded),
        }),
      });
      setFeedback(`Order ${order.orderNumber} approved and stock reserved.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmRejectOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalOrder || rejectReason.trim().length < 3) return;
    setBusyId(rejectModalOrder.id);
    setError(null);
    try {
      await apiRequest(`/orders/${rejectModalOrder.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason.trim() }),
      });
      setFeedback(`Order ${rejectModalOrder.orderNumber} rejected.`);
      setRejectModalOrder(null);
      setRejectReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const confirmDispatchOrder = async () => {
    if (!dispatchModalOrder || !selectedLocation) return;
    setBusyId(dispatchModalOrder.id);
    setFeedback(null);
    setError(null);
    try {
      const items = dispatchModalOrder.items
        .map((oi: any) => {
          const rem = Number(oi.orderedQuantity) - Number(oi.dispatchedQuantity);
          return rem > 0 ? { orderItemId: oi.id, quantity: String(rem) } : null;
        })
        .filter(Boolean);
      const res = await apiRequest<any>(`/orders/${dispatchModalOrder.id}/dispatches`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          sourceLocationId: selectedLocation,
          generateInvoice: true,
          items,
        }),
      });
      setFeedback(
        `Dispatched ${res.dispatch.dispatchNumber}${res.invoice ? ` — Invoice ${res.invoice.invoiceNumber} created.` : ''}`,
      );
      setDispatchModalOrder(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dispatch failed.');
    } finally {
      setBusyId(null);
    }
  };

  const statusBadgeVariant = (status: string): 'success' | 'danger' | 'warning' | 'info' => {
    if (status === 'DISPATCHED' || status === 'DELIVERED') return 'success';
    if (status === 'REJECTED' || status === 'CANCELLED') return 'danger';
    if (status === 'PENDING_APPROVAL' || status === 'SUBMITTED') return 'warning';
    return 'info';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Order Management</h2>
          <InfoTip text="Role-scoped order workflow and financial visibility across Owner, Accountant, and Dealer portals." />
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order or dealer..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
            />
          </div>
          {(can(PERMISSIONS.ORDERS_APPROVE) || can(PERMISSIONS.DISPATCHES_CREATE)) && locations.length > 0 && (
            <select
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  Warehouse: {l.name}
                </option>
              ))}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="PENDING_APPROVAL">Pending Approval</option>
            <option value="APPROVED">Approved</option>
            <option value="PARTIALLY_DISPATCHED">Partially Dispatched</option>
            <option value="DISPATCHED">Dispatched</option>
            <option value="DELIVERED">Delivered</option>
            <option value="REJECTED">Rejected</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">
          {feedback}
        </div>
      )}

      <Card>
        <CardHeader><CardTitle>Orders ({orders.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Order No</th>
                  <th className="px-4 py-3">Dealer</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3 text-right">Financials</th>
                  <th className="px-4 py-3">Invoices &amp; Payment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">Loading orders...</td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No orders found.</td></tr>
                ) : (
                  orders.map((o) => {
                    const invs = o.invoices || [];
                    return (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3.5">
                          <p className="font-mono font-semibold text-slate-900">{o.orderNumber}</p>
                          <p className="text-xs text-slate-500">{new Date(o.orderDate).toLocaleDateString('en-IN')}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-900">{o.dealer.businessName}</p>
                          <p className="text-xs text-slate-500">{o.dealer.dealerCode}</p>
                          {o.creditLimitExceeded && <Badge variant="warning">Credit Limit Exceeded</Badge>}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-600">
                          {o.items.map((i: any) => (
                            <div key={i.id}>
                              {i.item.name}: {Number(i.orderedQuantity)} {i.item.uom.code}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3.5 text-right text-xs">
                          <p className="font-semibold text-slate-900">{formatINR(o.totalAmount)}</p>
                          <p className="text-slate-500">
                            Sub: {formatINR(o.subtotal)} • GST: {formatINR(o.taxAmount)}
                          </p>
                          {Number(o.discountAmount) > 0 && (
                            <p className="text-emerald-700">Disc: −{formatINR(o.discountAmount)}</p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {invs.length === 0 ? (
                            <span className="text-slate-400">Not invoiced yet</span>
                          ) : (
                            <div className="space-y-1">
                              {invs.map((inv: any) => (
                                <div key={inv.id} className="flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-slate-800">{inv.invoiceNumber}</span>
                                  <Badge
                                    variant={
                                      inv.status === 'PAID'
                                        ? 'success'
                                        : inv.status === 'VOID'
                                          ? 'danger'
                                          : 'warning'
                                    }
                                  >
                                    {inv.status === 'PARTIALLY_PAID' ? 'PARTIAL' : inv.status}
                                  </Badge>
                                  {can(PERMISSIONS.INVOICES_READ) && (
                                    <button
                                      type="button"
                                      onClick={() => void openInvoicePdf(inv.id)}
                                      className="inline-flex items-center text-brand-600 hover:underline"
                                      title="Download Invoice PDF"
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <p className="text-[11px] text-slate-500">
                                Paid: {formatINR(invs.reduce((s: number, i: any) => s + Number(i.paidAmount || 0), 0))} • Due:{' '}
                                {formatINR(invs.reduce((s: number, i: any) => s + Number(i.outstandingAmount || 0), 0))}
                              </p>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant={statusBadgeVariant(o.status)}>
                            {o.status.replace(/_/g, ' ')}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => setDetailOrder(o)} title="View Financial & Order Details">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            {can(PERMISSIONS.ORDERS_APPROVE) &&
                              ['SUBMITTED', 'PENDING_APPROVAL'].includes(o.status) && (
                                <>
                                  <Button size="sm" loading={busyId === o.id} onClick={() => approveOrder(o)}>
                                    <Check className="h-3.5 w-3.5" /> Approve
                                  </Button>
                                  <Button size="sm" variant="danger" onClick={() => { setRejectModalOrder(o); setRejectReason(''); }}>
                                    <X className="h-3.5 w-3.5" /> Reject
                                  </Button>
                                </>
                              )}
                            {can(PERMISSIONS.DISPATCHES_CREATE) &&
                              ['APPROVED', 'PROCESSING', 'READY_FOR_DISPATCH', 'PARTIALLY_DISPATCHED'].includes(o.status) && (
                                <Button size="sm" variant="secondary" onClick={() => setDispatchModalOrder(o)}>
                                  <Truck className="h-3.5 w-3.5" /> Dispatch &amp; Invoice
                                </Button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Order Financial & Tracking Detail Modal */}
      {detailOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Order {detailOrder.orderNumber}</CardTitle>
                <p className="text-xs text-slate-500">
                  {detailOrder.dealer.businessName} ({detailOrder.dealer.dealerCode}) • {new Date(detailOrder.orderDate).toLocaleDateString('en-IN')}
                </p>
              </div>
              <Badge variant={statusBadgeVariant(detailOrder.status)}>{detailOrder.status.replace(/_/g, ' ')}</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-4">
                <div><p className="text-slate-500">Subtotal</p><p className="font-semibold">{formatINR(detailOrder.subtotal)}</p></div>
                <div><p className="text-slate-500">Discount</p><p className="font-semibold text-emerald-700">{formatINR(detailOrder.discountAmount)}</p></div>
                <div><p className="text-slate-500">GST / Tax</p><p className="font-semibold">{formatINR(detailOrder.taxAmount)}</p></div>
                <div><p className="text-slate-500">Order Total</p><p className="font-bold text-slate-900">{formatINR(detailOrder.totalAmount)}</p></div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Product</th>
                      <th className="px-3 py-2 text-right">Ordered</th>
                      <th className="px-3 py-2 text-right">Dispatched</th>
                      <th className="px-3 py-2 text-right">Rate</th>
                      <th className="px-3 py-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailOrder.items.map((it: any) => (
                      <tr key={it.id}>
                        <td className="px-3 py-2 font-medium">{it.item.name}</td>
                        <td className="px-3 py-2 text-right">{Number(it.orderedQuantity)} {it.item.uom.code}</td>
                        <td className="px-3 py-2 text-right">{Number(it.dispatchedQuantity)} {it.item.uom.code}</td>
                        <td className="px-3 py-2 text-right">{formatINR(it.unitRate)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatINR(it.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detailOrder.invoices?.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase text-slate-500">Linked Invoices</p>
                  {detailOrder.invoices.map((inv: any) => (
                    <div key={inv.id} className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</p>
                        <p className="text-slate-500">
                          Total {formatINR(inv.totalAmount)} • Paid {formatINR(inv.paidAmount)} • Balance {formatINR(inv.outstandingAmount)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={inv.status === 'PAID' ? 'success' : 'warning'}>{inv.status}</Badge>
                        {can(PERMISSIONS.INVOICES_READ) && (
                          <Button size="sm" variant="outline" onClick={() => void openInvoicePdf(inv.id)}>
                            <FileText className="h-3.5 w-3.5" /> PDF
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setDetailOrder(null)}>Close</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Reject Confirmation Modal */}
      {rejectModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Reject Order {rejectModalOrder.orderNumber}</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={confirmRejectOrder} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Rejection Reason *</label>
                  <textarea
                    required
                    minLength={3}
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Explain why this order is being rejected..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setRejectModalOrder(null)}>Cancel</Button>
                  <Button type="submit" variant="danger" loading={busyId === rejectModalOrder.id}>Confirm Reject</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Dispatch Confirmation Modal */}
      {dispatchModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Dispatch &amp; Generate Invoice</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-600">
                Dispatch remaining items for <strong>{dispatchModalOrder.orderNumber}</strong> from the selected warehouse and automatically generate a GST Sales Invoice?
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDispatchModalOrder(null)}>Cancel</Button>
                <Button loading={busyId === dispatchModalOrder.id} onClick={() => void confirmDispatchOrder()}>
                  Confirm Dispatch &amp; Invoice
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
