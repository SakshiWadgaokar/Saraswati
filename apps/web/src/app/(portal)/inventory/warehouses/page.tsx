'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, PurchaseOrderStatus, StockLocationType, formatINR } from '@erp/shared';
import { Boxes, CheckCircle2, FileText, PackageCheck, Plus, ShieldCheck, Truck } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

const WORKFLOW_STAGE_META: Record<string, { step: number; label: string; variant: 'default' | 'info' | 'warning' | 'success' | 'danger' }> = {
  DRAFT: { step: 1, label: '1. PO Created', variant: 'default' },
  PENDING_ACCEPTANCE: { step: 2, label: '2. Pending Acceptance', variant: 'warning' },
  ISSUED: { step: 2, label: '2. Pending Acceptance', variant: 'warning' },
  ACCEPTED: { step: 3, label: '3. PO Accepted', variant: 'info' },
  IN_TRANSIT: { step: 4, label: '4. Dispatched / In Transit', variant: 'info' },
  PARTIALLY_RECEIVED: { step: 5, label: '5. Partially Received', variant: 'warning' },
  RECEIVED: { step: 5, label: '5. Material Received', variant: 'info' },
  UNDER_VERIFICATION: { step: 6, label: '6. Material Verification', variant: 'warning' },
  COMPLETED: { step: 7, label: '7. Completed', variant: 'success' },
  CANCELLED: { step: 0, label: 'Cancelled', variant: 'danger' },
};

export default function WarehousesPage() {
  const { can } = useAuth();
  const canAcceptPo = can(PERMISSIONS.PURCHASES_ACCEPT);
  const canReceive = can(PERMISSIONS.GRN_RECEIVE);

  const [locations, setLocations] = useState<any[]>([]);
  const [selectedLoc, setSelectedLoc] = useState<any | null>(null);
  const [locBalances, setLocBalances] = useState<any[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<any[]>([]);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ code: '', name: '', locationType: StockLocationType.WAREHOUSE, address: '' });

  // Warehouse PO Receiving & Verification Modal
  const [activePo, setActivePo] = useState<any | null>(null);
  const [grnLines, setGrnLines] = useState<any[]>([]);
  const [challanRef, setChallanRef] = useState('');
  const [notes, setNotes] = useState('');
  const [discrepancyNotes, setDiscrepancyNotes] = useState('');

  const loadLocationInventory = async (loc: any) => {
    setSelectedLoc(loc);
    setLoadingBalances(true);
    try {
      const res = await apiRequest<any[]>(`/inventory/balances?locationId=${loc.id}`);
      setLocBalances(res);
    } catch {
      setLocBalances([]);
    } finally {
      setLoadingBalances(false);
    }
  };

  const load = useCallback(async () => {
    const [locRes, poRes] = await Promise.all([
      apiRequest<any[]>('/inventory/locations'),
      can(PERMISSIONS.PURCHASES_READ)
        ? apiRequest<{ data: any[] }>('/purchasing/purchase-orders?limit=50').catch(() => ({ data: [] }))
        : Promise.resolve({ data: [] }),
    ]);
    setLocations(locRes);
    setPurchaseOrders(poRes.data || []);
    if (locRes.length > 0 && !selectedLoc) {
      void loadLocationInventory(locRes[0]);
    }
  }, [can, selectedLoc]);

  useEffect(() => {
    void load();
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/inventory/locations', { method: 'POST', body: JSON.stringify(form) });
      setShowCreate(false);
      setForm({ code: '', name: '', locationType: StockLocationType.WAREHOUSE, address: '' });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to add location.');
    }
  };

  const openPoWorkflowModal = async (poId: string) => {
    setError(null);
    try {
      const full = await apiRequest<any>(`/purchasing/purchase-orders/${poId}`);
      setActivePo(full);
      setChallanRef('');
      setNotes('');
      setDiscrepancyNotes(full.discrepancyNotes || '');
      setGrnLines(
        (full.items || [])
          .map((i: any) => {
            const rem = Math.max(0, Number(i.orderedQuantity) - Number(i.receivedQuantity));
            return {
              purchaseOrderItemId: i.id,
              name: i.item?.name || 'Material',
              uom: i.item?.uom?.code || 'NOS',
              remaining: rem,
              receivedQuantity: rem > 0 ? String(rem) : '0',
              acceptedQuantity: rem > 0 ? String(rem) : '0',
              rejectedQuantity: '0',
              rejectionReason: '',
            };
          })
          .filter((l: any) => l.remaining > 0),
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load PO workflow.');
    }
  };

  const acceptPo = async (po: any) => {
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${po.id}/accept`, { method: 'POST', body: JSON.stringify({}) });
      setFeedback(`PO ${po.poNumber} accepted globally.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Acceptance failed.');
    } finally {
      setSaving(false);
    }
  };

  const markInTransit = async (po: any) => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${po.id}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: PurchaseOrderStatus.IN_TRANSIT, notes: 'Marked dispatched / in transit' }),
      });
      setFeedback(`PO ${po.poNumber} marked as Dispatched / In Transit.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed.');
    } finally {
      setSaving(false);
    }
  };

  const submitReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePo || !selectedLoc) return;
    const valid = grnLines.filter((l) => Number(l.receivedQuantity) > 0);
    if (!valid.length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<any>(`/purchasing/purchase-orders/${activePo.id}/receipts`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          locationId: selectedLoc.id,
          challanRef: challanRef || null,
          notes: notes || null,
          items: valid.map((l) => ({
            purchaseOrderItemId: l.purchaseOrderItemId,
            receivedQuantity: String(Number(l.receivedQuantity)),
            acceptedQuantity: String(Number(l.acceptedQuantity)),
            rejectedQuantity: String(Number(l.rejectedQuantity || 0)),
            rejectionReason: l.rejectionReason || null,
          })),
        }),
      });
      setFeedback(`GRN ${res.grn.grnNumber} recorded into ${selectedLoc.name}. Complete material verification to finish this PO.`);
      await openPoWorkflowModal(activePo.id);
      await load();
      await loadLocationInventory(selectedLoc);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Receiving failed.');
    } finally {
      setSaving(false);
    }
  };

  const submitVerify = async (approved: boolean, completeOrder: boolean) => {
    if (!activePo) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${activePo.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          approved,
          discrepancyNotes: discrepancyNotes || null,
          notes: notes || null,
          completeOrder,
        }),
      });
      setFeedback(
        completeOrder
          ? `PO ${activePo.poNumber} verified and marked Completed.`
          : approved
            ? `PO ${activePo.poNumber} verified.`
            : `Discrepancy recorded on PO ${activePo.poNumber}.`,
      );
      await openPoWorkflowModal(activePo.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setSaving(false);
    }
  };

  const completePo = async (po: any) => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${po.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Completed after receiving and verification' }),
      });
      setFeedback(`PO ${po.poNumber} marked Completed.`);
      await load();
      if (activePo?.id === po.id) await openPoWorkflowModal(po.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete PO.');
    } finally {
      setSaving(false);
    }
  };

  const openPoPdf = async (poId: string) => {
    const res = await apiRequest<{ url: string }>(`/documents/purchase-orders/${poId}/pdf`);
    window.open(res.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Warehouses &amp; Inbound Receiving</h2>
          <InfoTip text="Click any warehouse to view live stock, and process inbound Purchase Orders through Acceptance → In Transit → Receiving → Verification → Completed." />
        </div>
        {can(PERMISSIONS.LOCATIONS_MANAGE) && (
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4" /> Add Location</Button>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {feedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {locations.map((loc) => {
          const isSelected = selectedLoc?.id === loc.id;
          return (
            <button
              key={loc.id}
              type="button"
              onClick={() => void loadLocationInventory(loc)}
              className="text-left"
            >
              <Card
                className={`h-full transition-all hover:-translate-y-0.5 hover:shadow-md ${
                  isSelected ? 'border-brand-600 ring-2 ring-brand-500/20' : 'hover:border-slate-300'
                }`}
              >
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-slate-500">{loc.code}</span>
                    <Badge variant={isSelected ? 'success' : 'info'}>
                      {loc.locationType.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                  <p className="mt-2 text-lg font-semibold text-slate-900">{loc.name}</p>
                  <p className="mt-1 text-xs text-slate-500">{loc.address || 'No address specified'}</p>
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-brand-600">
                    <Boxes className="h-3.5 w-3.5" />
                    {isSelected ? 'Viewing inventory below' : 'Click to view inventory'}
                  </p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Warehouse Inbound Purchase Orders — SINGLE Dedicated Action Column */}
      {can(PERMISSIONS.PURCHASES_READ) && (
        <Card>
          <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <CardTitle>Warehouse Inbound Purchase Orders ({purchaseOrders.length})</CardTitle>
              <p className="text-xs text-slate-500">
                Orders are only marked Completed after receiving and material verification are explicitly completed.
              </p>
            </div>
            {selectedLoc && <Badge variant="info">Active Receiving Warehouse: {selectedLoc.name}</Badge>}
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-4 py-3">PO Number</th>
                    <th className="px-4 py-3">Supplier</th>
                    <th className="px-4 py-3">Materials &amp; Qty</th>
                    <th className="px-4 py-3">Workflow Stage</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchaseOrders.length === 0 ? (
                    <tr><td colSpan={5} className="p-8 text-center text-slate-500">No purchase orders in warehouse queue.</td></tr>
                  ) : (
                    purchaseOrders.map((po) => {
                      const stage = WORKFLOW_STAGE_META[po.status] || { step: 0, label: po.status, variant: 'info' as const };
                      return (
                        <tr key={po.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <p className="font-mono font-semibold text-slate-900">{po.poNumber}</p>
                            <p className="text-xs text-slate-500">{new Date(po.orderDate).toLocaleDateString('en-IN')}</p>
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{po.supplier?.name}</p>
                            {po.acceptedByName && (
                              <p className="text-[11px] text-emerald-700">
                                Accepted: {po.acceptedByName} ({String(po.acceptedByRole || '').replace(/_/g, ' ')})
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-700">
                            {(po.items || []).map((i: any) => (
                              <div key={i.id}>
                                {i.item?.name}: {Number(i.receivedQuantity)}/{Number(i.orderedQuantity)} {i.item?.uom?.code}
                              </div>
                            ))}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={stage.variant}>{stage.label}</Badge>
                            {po.discrepancyNotes && (
                              <p className="mt-1 text-[11px] text-amber-700">Discrepancy: {po.discrepancyNotes}</p>
                            )}
                          </td>
                          {/* SINGLE DEDICATED ACTION COLUMN */}
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex flex-wrap justify-end gap-1.5">
                              {['DRAFT', 'PENDING_ACCEPTANCE', 'ISSUED'].includes(po.status) && canAcceptPo && !po.acceptedAt && (
                                <Button size="sm" loading={saving} onClick={() => void acceptPo(po)}>
                                  <ShieldCheck className="h-3.5 w-3.5" /> Accept PO
                                </Button>
                              )}
                              {po.status === 'ACCEPTED' && canReceive && (
                                <>
                                  <Button size="sm" variant="outline" loading={saving} onClick={() => void markInTransit(po)}>
                                    <Truck className="h-3.5 w-3.5" /> Mark In Transit
                                  </Button>
                                  <Button size="sm" onClick={() => void openPoWorkflowModal(po.id)}>
                                    <PackageCheck className="h-3.5 w-3.5" /> Receive
                                  </Button>
                                </>
                              )}
                              {['IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(po.status) && canReceive && (
                                <Button size="sm" onClick={() => void openPoWorkflowModal(po.id)}>
                                  <PackageCheck className="h-3.5 w-3.5" /> Receive Material
                                </Button>
                              )}
                              {po.status === 'RECEIVED' && canReceive && (
                                <Button size="sm" variant="secondary" onClick={() => void openPoWorkflowModal(po.id)}>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Verify Material
                                </Button>
                              )}
                              {po.status === 'UNDER_VERIFICATION' && canReceive && (
                                <>
                                  <Button size="sm" variant="outline" onClick={() => void openPoWorkflowModal(po.id)}>
                                    Update Verification
                                  </Button>
                                  {po.verifiedAt && (
                                    <Button size="sm" loading={saving} onClick={() => void completePo(po)}>
                                      <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                                    </Button>
                                  )}
                                </>
                              )}
                              {['COMPLETED', 'CANCELLED'].includes(po.status) && (
                                <Button size="sm" variant="outline" onClick={() => void openPoWorkflowModal(po.id)}>
                                  View Record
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
      )}

      {selectedLoc && (
        <Card>
          <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <CardTitle>
              Inventory Available in {selectedLoc.name} ({locBalances.length} item{locBalances.length === 1 ? '' : 's'})
            </CardTitle>
            <Badge variant="info">{selectedLoc.code}</Badge>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-5 py-3">Item / Code</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3 text-right">Available Stock</th>
                    <th className="px-5 py-3 text-right">Unit Cost</th>
                    <th className="px-5 py-3 text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingBalances ? (
                    <tr><td colSpan={5} className="p-8 text-center text-slate-500">Loading inventory for {selectedLoc.name}...</td></tr>
                  ) : locBalances.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-500">
                        No inventory recorded in {selectedLoc.name} yet.
                      </td>
                    </tr>
                  ) : (
                    locBalances.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <p className="font-medium text-slate-900">{b.item.name}</p>
                          <p className="font-mono text-xs text-slate-500">{b.item.sku || b.item.productCode || 'No code'}</p>
                        </td>
                        <td className="px-5 py-3 text-xs">
                          <Badge>{String(b.item.itemType || '').replace(/_/g, ' ')}</Badge>
                        </td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          {Number(b.availableQuantity)} {b.item.uom.code}
                        </td>
                        <td className="px-5 py-3 text-right">{formatINR(b.averageUnitCost)}</td>
                        <td className="px-5 py-3 text-right font-semibold">{formatINR(b.stockValue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Warehouse PO Receiving & Verification Modal */}
      {activePo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Warehouse Workflow — {activePo.poNumber}</CardTitle>
                <p className="text-xs text-slate-500">
                  Supplier: {activePo.supplier?.name} • Receiving Into: {selectedLoc?.name || 'Main Warehouse'}
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void openPoPdf(activePo.id)}>
                <FileText className="h-3.5 w-3.5" /> PO PDF
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {canReceive && ['ACCEPTED', 'ISSUED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(activePo.status) && grnLines.length > 0 && (
                <form onSubmit={submitReceive} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="text-sm font-semibold text-slate-900">Record Material Receipt (Editable Quantities)</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Delivery Challan / LR Ref" value={challanRef} onChange={(e) => setChallanRef(e.target.value)} />
                    <Input label="Receiving Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                  {grnLines.map((gl, idx) => (
                    <div key={gl.purchaseOrderItemId} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs sm:grid-cols-12 items-end">
                      <div className="sm:col-span-4">
                        <p className="font-semibold">{gl.name}</p>
                        <p className="text-[11px] text-slate-500">Open: {gl.remaining} {gl.uom}</p>
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Received"
                          type="number"
                          step="any"
                          min="0"
                          value={gl.receivedQuantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGrnLines((prev) => {
                              const next = [...prev];
                              next[idx] = { ...next[idx], receivedQuantity: val, acceptedQuantity: val, rejectedQuantity: '0' };
                              return next;
                            });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Accepted"
                          type="number"
                          step="any"
                          min="0"
                          value={gl.acceptedQuantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGrnLines((prev) => {
                              const next = [...prev];
                              const rec = Number(next[idx].receivedQuantity || 0);
                              next[idx] = { ...next[idx], acceptedQuantity: val, rejectedQuantity: String(Math.max(0, rec - Number(val || 0))) };
                              return next;
                            });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Rejected"
                          type="number"
                          step="any"
                          min="0"
                          value={gl.rejectedQuantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setGrnLines((prev) => {
                              const next = [...prev];
                              const rec = Number(next[idx].receivedQuantity || 0);
                              next[idx] = { ...next[idx], rejectedQuantity: val, acceptedQuantity: String(Math.max(0, rec - Number(val || 0))) };
                              return next;
                            });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <Input
                          label="Discrepancy"
                          value={gl.rejectionReason}
                          onChange={(e) =>
                            setGrnLines((prev) => {
                              const next = [...prev];
                              next[idx] = { ...next[idx], rejectionReason: e.target.value };
                              return next;
                            })
                          }
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>Save Material Receipt</Button>
                  </div>
                </form>
              )}

              {canReceive && ['PARTIALLY_RECEIVED', 'RECEIVED', 'UNDER_VERIFICATION'].includes(activePo.status) && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <p className="text-sm font-semibold text-slate-900">Material Verification &amp; Completion</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Verification Remarks" value={notes} onChange={(e) => setNotes(e.target.value)} />
                    <Input label="Discrepancy Report" value={discrepancyNotes} onChange={(e) => setDiscrepancyNotes(e.target.value)} />
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="sm" variant="danger" loading={saving} onClick={() => void submitVerify(false, false)}>
                      Report Discrepancy
                    </Button>
                    <Button size="sm" variant="outline" loading={saving} onClick={() => void submitVerify(true, false)}>
                      Verify Material
                    </Button>
                    <Button size="sm" loading={saving} onClick={() => void submitVerify(true, true)}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Complete PO
                    </Button>
                  </div>
                </div>
              )}

              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Action Audit Log</p>
                <div className="space-y-1.5">
                  {(activePo.statusHistory || []).map((h: any) => (
                    <div key={h.id} className="flex items-start justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <p className="font-semibold">{h.action.replace(/_/g, ' ')} → {h.toStatus.replace(/_/g, ' ')}</p>
                        {h.notes && <p className="text-slate-600">{h.notes}</p>}
                        <p className="text-[11px] text-slate-500">By {h.performedByName} ({String(h.performedByRole || '').replace(/_/g, ' ')})</p>
                      </div>
                      <span className="text-[11px] text-slate-500">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setActivePo(null)}>Close</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Add Stock Location</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={create} className="space-y-4">
                <Input label="Location Code" required placeholder="WH-NORTH" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
                <Input label="Location Name" required placeholder="North Distribution Warehouse" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <div>
                  <label className="block text-sm font-medium text-slate-700">Type *</label>
                  <select value={form.locationType} onChange={(e) => setForm({ ...form, locationType: e.target.value as any })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    {Object.values(StockLocationType).map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                  </select>
                </div>
                <Input label="Address (Optional)" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit">Save Location</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
