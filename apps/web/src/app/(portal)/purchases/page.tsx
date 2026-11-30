'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { PERMISSIONS, PurchaseOrderStatus, formatINR } from '@erp/shared';
import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

interface PoLineDraft {
  itemId: string;
  itemName: string;
  sku: string | null;
  uom: string;
  availableStock: number;
  orderedQuantity: string;
  unitRate: string;
  taxRate: string;
}

const PO_STATUS_LABELS: Record<string, { label: string; variant: 'default' | 'info' | 'warning' | 'success' | 'danger' }> = {
  DRAFT: { label: 'Created (Draft)', variant: 'default' },
  PENDING_ACCEPTANCE: { label: 'Pending Acceptance', variant: 'warning' },
  ISSUED: { label: 'Issued (Pending Accept)', variant: 'warning' },
  ACCEPTED: { label: 'Accepted', variant: 'info' },
  IN_TRANSIT: { label: 'Dispatched / In Transit', variant: 'info' },
  PARTIALLY_RECEIVED: { label: 'Partially Received', variant: 'warning' },
  RECEIVED: { label: 'Material Received', variant: 'info' },
  UNDER_VERIFICATION: { label: 'Material Verification', variant: 'warning' },
  COMPLETED: { label: 'Completed', variant: 'success' },
  CANCELLED: { label: 'Cancelled', variant: 'danger' },
};

export default function PurchasesPage() {
  const { can } = useAuth();
  const canManagePo = can(PERMISSIONS.PURCHASES_MANAGE);
  const canAcceptPo = can(PERMISSIONS.PURCHASES_ACCEPT);
  const canReceive = can(PERMISSIONS.GRN_RECEIVE);

  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [rawMaterials, setRawMaterials] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [selectedLoc, setSelectedLoc] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit PO Modal
  const [showPoModal, setShowPoModal] = useState(false);
  const [editingPo, setEditingPo] = useState<any | null>(null);
  const [materialSearch, setMaterialSearch] = useState('');
  const [poForm, setPoForm] = useState({
    supplierId: '',
    expectedDate: '',
    paymentTerms: 'Net 30 Days',
    deliveryDetails: '',
    notes: '',
    lines: [] as PoLineDraft[],
  });

  // Delete/Cancel confirmation modal
  const [deletePoTarget, setDeletePoTarget] = useState<any | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Workflow / Manage / GRN / Verify Modal
  const [managePo, setManagePo] = useState<any | null>(null);
  const [grnLines, setGrnLines] = useState<
    Array<{ purchaseOrderItemId: string; name: string; uom: string; remaining: number; receivedQuantity: string; acceptedQuantity: string; rejectedQuantity: string; rejectionReason: string }>
  >([]);
  const [grnChallan, setGrnChallan] = useState('');
  const [grnNotes, setGrnNotes] = useState('');
  const [verifyDiscrepancy, setVerifyDiscrepancy] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');

  // PDF Preview Modal
  const [pdfPreview, setPdfPreview] = useState<{ poNumber: string; url: string; fileName: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '50',
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(search ? { search } : {}),
      });
      const [poRes, supRes, rmRes, allItemRes, locRes] = await Promise.all([
        apiRequest<{ data: any[] }>(`/purchasing/purchase-orders?${qs}`).catch(() => ({ data: [] })),
        apiRequest<{ data: any[] }>('/purchasing/suppliers?limit=100').catch(() => ({ data: [] })),
        apiRequest<{ data: any[] }>('/inventory/items?limit=100&itemType=RAW_MATERIAL').catch(() => ({ data: [] })),
        apiRequest<{ data: any[] }>('/inventory/items?limit=100').catch(() => ({ data: [] })),
        apiRequest<any[]>('/inventory/locations').catch(() => []),
      ]);
      setPos(poRes.data || []);
      setSuppliers(supRes.data || []);
      setRawMaterials(rmRes.data?.length ? rmRes.data : allItemRes.data || []);
      setLocations(locRes || []);
      setSelectedLoc((prev) => prev || locRes.find((l: any) => l.locationType === 'MAIN_WAREHOUSE')?.id || locRes[0]?.id || '');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => s.id === poForm.supplierId) || null,
    [suppliers, poForm.supplierId],
  );

  const searchableMaterials = useMemo(() => {
    const q = materialSearch.trim().toLowerCase();
    return rawMaterials
      .filter((m) => {
        if (!q) return true;
        return (
          m.name?.toLowerCase().includes(q) ||
          (m.sku && m.sku.toLowerCase().includes(q)) ||
          (m.productCode && m.productCode.toLowerCase().includes(q))
        );
      })
      .slice(0, 12);
  }, [rawMaterials, materialSearch]);

  const addMaterialLine = (item: any) => {
    setPoForm((prev) => {
      if (prev.lines.some((l) => l.itemId === item.id)) {
        return prev;
      }
      return {
        ...prev,
        lines: [
          ...prev.lines,
          {
            itemId: item.id,
            itemName: item.name,
            sku: item.sku || item.productCode || null,
            uom: item.uom?.code || 'NOS',
            availableStock: Number(item.totalAvailable ?? item.availableQuantity ?? 0),
            orderedQuantity: '10',
            unitRate: String(Number(item.standardCost || 0)),
            taxRate: String(Number(item.defaultTaxRate || 0)),
          },
        ],
      };
    });
    setMaterialSearch('');
  };

  const openCreatePo = () => {
    const defaultSup = suppliers[0];
    setEditingPo(null);
    setMaterialSearch('');
    setError(null);
    setPoForm({
      supplierId: defaultSup?.id || '',
      expectedDate: '',
      paymentTerms: defaultSup ? `Net ${defaultSup.paymentTermsDays} Days` : 'Net 30 Days',
      deliveryDetails: '',
      notes: '',
      lines: [],
    });
    setShowPoModal(true);
  };

  const openEditPo = (po: any) => {
    setEditingPo(po);
    setMaterialSearch('');
    setError(null);
    setPoForm({
      supplierId: po.supplierId,
      expectedDate: po.expectedDate ? new Date(po.expectedDate).toISOString().slice(0, 10) : '',
      paymentTerms: po.paymentTerms || '',
      deliveryDetails: po.deliveryDetails || '',
      notes: po.notes || '',
      lines: (po.items || []).map((line: any) => ({
        itemId: line.itemId,
        itemName: line.item?.name || 'Material',
        sku: line.item?.sku || line.item?.productCode || null,
        uom: line.item?.uom?.code || 'NOS',
        availableStock: 0,
        orderedQuantity: String(Number(line.orderedQuantity)),
        unitRate: String(Number(line.unitRate)),
        taxRate: String(Number(line.taxRate || 0)),
      })),
    });
    setShowPoModal(true);
  };

  const poTotals = useMemo(() => {
    let subtotal = 0;
    let gst = 0;
    for (const l of poForm.lines) {
      const sub = Number(l.orderedQuantity || 0) * Number(l.unitRate || 0);
      const tax = (sub * Number(l.taxRate || 0)) / 100;
      subtotal += sub;
      gst += tax;
    }
    return { subtotal, gst, grandTotal: subtotal + gst };
  }, [poForm.lines]);

  const submitPo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    if (!poForm.supplierId) {
      setError('Please select a supplier.');
      return;
    }
    if (poForm.lines.length === 0) {
      setError('Search and add at least one raw material to the Purchase Order.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        supplierId: poForm.supplierId,
        expectedDate: poForm.expectedDate || null,
        paymentTerms: poForm.paymentTerms || null,
        deliveryDetails: poForm.deliveryDetails || null,
        notes: poForm.notes || null,
        items: poForm.lines.map((l) => ({
          itemId: l.itemId,
          orderedQuantity: String(Number(l.orderedQuantity)),
          unitRate: String(Number(l.unitRate)),
          taxRate: Number(l.taxRate || 0),
        })),
      };
      if (editingPo) {
        await apiRequest(`/purchasing/purchase-orders/${editingPo.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(`Purchase Order ${editingPo.poNumber} updated.`);
      } else {
        await apiRequest('/purchasing/purchase-orders', {
          method: 'POST',
          body: JSON.stringify({ ...payload, submitForAcceptance: true }),
        });
        setFeedback('Purchase Order created and submitted for acceptance (stock updates only after receiving).');
      }
      setShowPoModal(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save Purchase Order.');
    } finally {
      setSaving(false);
    }
  };

  const handleAcceptPo = async (po: any) => {
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      await apiRequest(`/purchasing/purchase-orders/${po.id}/accept`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setFeedback(`Purchase Order ${po.poNumber} accepted globally. Ready for dispatch & warehouse receiving.`);
      if (managePo?.id === po.id) await openManagePo(po.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to accept Purchase Order.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteOrCancelPo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePoTarget) return;
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>(`/purchasing/purchase-orders/${deletePoTarget.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ reason: cancelReason.trim() || 'Cancelled by authorized user' }),
      });
      setFeedback(res.message);
      setDeletePoTarget(null);
      setCancelReason('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete/cancel Purchase Order.');
    } finally {
      setSaving(false);
    }
  };

  const openPoPdf = async (po: any, downloadOnly = false) => {
    setError(null);
    try {
      const res = await apiRequest<{ url: string; fileName: string }>(`/documents/purchase-orders/${po.id}/pdf`);
      if (downloadOnly) {
        const a = document.createElement('a');
        a.href = res.url;
        a.download = res.fileName || `${po.poNumber}.pdf`;
        a.target = '_blank';
        a.click();
      } else {
        setPdfPreview({ poNumber: po.poNumber, url: res.url, fileName: res.fileName });
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate Purchase Order PDF.');
    }
  };

  const openManagePo = async (poId: string) => {
    setError(null);
    try {
      const full = await apiRequest<any>(`/purchasing/purchase-orders/${poId}`);
      setManagePo(full);
      setGrnChallan('');
      setGrnNotes('');
      setVerifyDiscrepancy(full.discrepancyNotes || '');
      setVerifyNotes('');
      setGrnLines(
        (full.items || [])
          .map((i: any) => {
            const rem = Math.max(0, Number(i.orderedQuantity) - Number(i.receivedQuantity));
            return {
              purchaseOrderItemId: i.id,
              name: i.item?.name || 'Item',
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
      setError(err instanceof ApiError ? err.message : 'Unable to load Purchase Order details.');
    }
  };

  const advancePoStatus = async (poId: string, status: PurchaseOrderStatus, notes?: string) => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${poId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status, notes }),
      });
      setFeedback(`PO status updated to ${status.replace(/_/g, ' ')}.`);
      await openManagePo(poId);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update status.');
    } finally {
      setSaving(false);
    }
  };

  const submitGrn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!managePo || !selectedLoc) return;
    const valid = grnLines.filter((l) => Number(l.receivedQuantity) > 0);
    if (valid.length === 0) {
      setError('Enter received quantity for at least one material.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiRequest<any>(`/purchasing/purchase-orders/${managePo.id}/receipts`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          locationId: selectedLoc,
          challanRef: grnChallan || null,
          notes: grnNotes || null,
          items: valid.map((l) => ({
            purchaseOrderItemId: l.purchaseOrderItemId,
            receivedQuantity: String(Number(l.receivedQuantity)),
            acceptedQuantity: String(Number(l.acceptedQuantity)),
            rejectedQuantity: String(Number(l.rejectedQuantity || 0)),
            rejectionReason: l.rejectionReason || null,
          })),
        }),
      });
      setFeedback(`Goods Receipt ${res.grn.grnNumber} recorded. Proceed to Material Verification before completing PO.`);
      await openManagePo(managePo.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record Goods Receipt.');
    } finally {
      setSaving(false);
    }
  };

  const submitVerification = async (approved: boolean, completeOrder: boolean) => {
    if (!managePo) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/purchasing/purchase-orders/${managePo.id}/verify`, {
        method: 'POST',
        body: JSON.stringify({
          approved,
          discrepancyNotes: verifyDiscrepancy || null,
          notes: verifyNotes || null,
          completeOrder,
        }),
      });
      setFeedback(
        completeOrder
          ? `Purchase Order ${managePo.poNumber} verified and marked Completed.`
          : approved
            ? `Material verification saved for ${managePo.poNumber}.`
            : `Discrepancy recorded on ${managePo.poNumber}.`,
      );
      await openManagePo(managePo.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setSaving(false);
    }
  };

  const renderPoActionCell = (po: any) => {
    const canEditThis =
      canManagePo &&
      !['RECEIVED', 'UNDER_VERIFICATION', 'COMPLETED', 'CANCELLED'].includes(po.status) &&
      (po._count?.goodsReceipts ?? 0) === 0;
    const canDeleteThis = canManagePo && po.status !== 'COMPLETED' && po.status !== 'CANCELLED';

    return (
      <div className="flex flex-wrap items-center justify-end gap-1.5">
        {canAcceptPo && ['DRAFT', 'PENDING_ACCEPTANCE', 'ISSUED'].includes(po.status) && !po.acceptedAt && (
          <Button size="sm" onClick={() => void handleAcceptPo(po)} loading={saving}>
            <ShieldCheck className="h-3.5 w-3.5" /> Accept PO
          </Button>
        )}
        {canReceive && ['ACCEPTED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED', 'RECEIVED', 'UNDER_VERIFICATION'].includes(po.status) && (
          <Button size="sm" variant="secondary" onClick={() => void openManagePo(po.id)}>
            <PackageCheck className="h-3.5 w-3.5" />
            {po.status === 'RECEIVED' || po.status === 'UNDER_VERIFICATION' ? 'Verify' : 'Receive / Track'}
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => void openPoPdf(po, false)} title="Preview & Download PO PDF">
          <FileText className="h-3.5 w-3.5" /> PDF
        </Button>
        <Button size="sm" variant="outline" onClick={() => void openManagePo(po.id)} title="View Workflow & History">
          <Eye className="h-3.5 w-3.5" />
        </Button>
        {canEditThis && (
          <Button size="sm" variant="outline" onClick={() => openEditPo(po)} title="Edit PO">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        {canDeleteThis && (
          <Button size="sm" variant="danger" onClick={() => { setDeletePoTarget(po); setCancelReason(''); }} title="Delete / Cancel PO">
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Purchase Orders &amp; Procurement</h2>
          <InfoTip text="Create multi-material Purchase Orders with searchable raw materials, PDF generation, role-based PO acceptance (Owner / Accountant / Inventory Manager), and verified warehouse receiving." />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {locations.length > 0 && (
            <select
              value={selectedLoc}
              onChange={(e) => setSelectedLoc(e.target.value)}
              className="min-w-[200px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {locations.map((l) => (
                <option key={l.id} value={l.id}>Receive Into: {l.name}</option>
              ))}
            </select>
          )}
          {canManagePo && (
            <Button onClick={openCreatePo}>
              <Plus className="h-4 w-4" /> New Purchase Order
            </Button>
          )}
        </div>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {feedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Purchase Orders ({pos.length})</CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_ACCEPTANCE">Pending Acceptance</option>
              <option value="ACCEPTED">Accepted</option>
              <option value="IN_TRANSIT">In Transit</option>
              <option value="PARTIALLY_RECEIVED">Partially Received</option>
              <option value="RECEIVED">Material Received</option>
              <option value="UNDER_VERIFICATION">Under Verification</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PO or supplier..."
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
                  <th className="px-4 py-3">PO Number</th>
                  <th className="px-4 py-3">Supplier &amp; Supplies</th>
                  <th className="px-4 py-3">Materials</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Status &amp; Acceptance</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">Loading purchase orders...</td></tr>
                ) : pos.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">No purchase orders found.</td></tr>
                ) : (
                  pos.map((po) => {
                    const st = PO_STATUS_LABELS[po.status] || { label: po.status, variant: 'info' as const };
                    return (
                      <tr key={po.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3.5">
                          <p className="font-mono font-semibold text-slate-900">{po.poNumber}</p>
                          <p className="text-xs text-slate-500">{new Date(po.orderDate).toLocaleDateString('en-IN')}</p>
                        </td>
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-slate-900">{po.supplier?.name}</p>
                          {po.supplier?.supplyCategories?.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {po.supplier.supplyCategories.slice(0, 3).map((cat: string) => (
                                <Badge key={cat} variant="default">{cat}</Badge>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          {(po.items || []).map((i: any) => (
                            <div key={i.id}>
                              {i.item?.name}: <strong>{Number(i.orderedQuantity)}</strong> {i.item?.uom?.code}
                              {Number(i.receivedQuantity) > 0 && (
                                <span className="text-emerald-700"> (Rec: {Number(i.receivedQuantity)})</span>
                              )}
                            </div>
                          ))}
                        </td>
                        <td className="px-4 py-3.5 text-right font-semibold">{formatINR(po.totalAmount)}</td>
                        <td className="px-4 py-3.5">
                          <Badge variant={st.variant}>{st.label}</Badge>
                          {po.acceptedByName && (
                            <p className="mt-1 text-[11px] text-emerald-700">
                              Accepted by {po.acceptedByName} ({String(po.acceptedByRole || '').replace(/_/g, ' ')})
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">{renderPoActionCell(po)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Create / Edit Purchase Order Modal with Searchable Multi-Raw-Material Picker */}
      {showPoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <CardHeader>
              <CardTitle>{editingPo ? `Edit Purchase Order — ${editingPo.poNumber}` : 'Create Purchase Order'}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitPo} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Supplier *</label>
                    <select
                      required
                      value={poForm.supplierId}
                      onChange={(e) => {
                        const sup = suppliers.find((s) => s.id === e.target.value);
                        setPoForm({
                          ...poForm,
                          supplierId: e.target.value,
                          paymentTerms: sup ? `Net ${sup.paymentTermsDays} Days` : poForm.paymentTerms,
                        });
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    >
                      <option value="">Select Supplier</option>
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.supplierCode})
                          {s.supplyCategories?.length ? ` — ${s.supplyCategories.join(', ')}` : ''}
                        </option>
                      ))}
                    </select>
                    {selectedSupplier?.supplyCategories?.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className="text-[11px] text-slate-500">Supplies:</span>
                        {selectedSupplier.supplyCategories.map((cat: string) => (
                          <Badge key={cat} variant="info">{cat}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                  <Input
                    label="Expected Delivery Date"
                    type="date"
                    value={poForm.expectedDate}
                    onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })}
                  />
                </div>

                {/* Searchable Raw Material Selection (replaces old dropdown) */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <label className="block text-sm font-semibold text-slate-800">
                    Search &amp; Add Raw Materials
                  </label>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      value={materialSearch}
                      onChange={(e) => setMaterialSearch(e.target.value)}
                      placeholder="Type raw material name, SKU, or product code to search..."
                      className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                  <div className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 bg-white">
                    {searchableMaterials.length === 0 ? (
                      <p className="p-3 text-center text-xs text-slate-400">No matching raw materials found.</p>
                    ) : (
                      searchableMaterials.map((mat) => {
                        const alreadyAdded = poForm.lines.some((l) => l.itemId === mat.id);
                        return (
                          <button
                            key={mat.id}
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => addMaterialLine(mat)}
                            className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors ${
                              alreadyAdded ? 'bg-slate-50 text-slate-400' : 'hover:bg-indigo-50'
                            }`}
                          >
                            <div>
                              <p className="font-semibold text-slate-900">{mat.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {mat.sku || mat.productCode || 'No Code'} • Stock: {Number(mat.totalAvailable ?? mat.availableQuantity ?? 0)} {mat.uom?.code || ''} • Est. Rate: {formatINR(mat.standardCost || 0)}
                                {mat.preferredSupplier?.name ? ` • Preferred Supplier: ${mat.preferredSupplier.name}` : ''}
                              </p>
                            </div>
                            <span className="font-semibold text-brand-600">
                              {alreadyAdded ? 'Added' : '+ Add'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Selected PO Raw Material Lines */}
                {poForm.lines.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Raw Material</th>
                          <th className="px-3 py-2 w-24">Qty</th>
                          <th className="px-3 py-2 w-28">Rate (₹)</th>
                          <th className="px-3 py-2 w-20">GST %</th>
                          <th className="px-3 py-2 text-right">Line Total</th>
                          <th className="px-3 py-2 w-10" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {poForm.lines.map((line, idx) => {
                          const sub = Number(line.orderedQuantity || 0) * Number(line.unitRate || 0);
                          const total = sub + (sub * Number(line.taxRate || 0)) / 100;
                          return (
                            <tr key={line.itemId}>
                              <td className="px-3 py-2">
                                <p className="font-semibold text-slate-900">{line.itemName}</p>
                                <p className="text-[11px] text-slate-500">
                                  {line.sku || 'No Code'} • Unit: {line.uom}
                                </p>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="any"
                                  min="0.0001"
                                  required
                                  value={line.orderedQuantity}
                                  onChange={(e) =>
                                    setPoForm((prev) => {
                                      const next = [...prev.lines];
                                      next[idx] = { ...next[idx], orderedQuantity: e.target.value };
                                      return { ...prev, lines: next };
                                    })
                                  }
                                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  required
                                  value={line.unitRate}
                                  onChange={(e) =>
                                    setPoForm((prev) => {
                                      const next = [...prev.lines];
                                      next[idx] = { ...next[idx], unitRate: e.target.value };
                                      return { ...prev, lines: next };
                                    })
                                  }
                                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  max="100"
                                  value={line.taxRate}
                                  onChange={(e) =>
                                    setPoForm((prev) => {
                                      const next = [...prev.lines];
                                      next[idx] = { ...next[idx], taxRate: e.target.value };
                                      return { ...prev, lines: next };
                                    })
                                  }
                                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-semibold">{formatINR(total)}</td>
                              <td className="px-3 py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPoForm((prev) => ({
                                      ...prev,
                                      lines: prev.lines.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="text-red-500 hover:text-red-700"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Payment Terms"
                    placeholder="e.g. Net 30 Days"
                    value={poForm.paymentTerms}
                    onChange={(e) => setPoForm({ ...poForm, paymentTerms: e.target.value })}
                  />
                  <Input
                    label="Delivery Details / Warehouse Instructions"
                    placeholder="e.g. Deliver to Main Warehouse Gate 2"
                    value={poForm.deliveryDetails}
                    onChange={(e) => setPoForm({ ...poForm, deliveryDetails: e.target.value })}
                  />
                  <div className="sm:col-span-2">
                    <Input
                      label="Notes"
                      value={poForm.notes}
                      onChange={(e) => setPoForm({ ...poForm, notes: e.target.value })}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-3 text-xs text-white">
                  <span>Subtotal: <strong>{formatINR(poTotals.subtotal)}</strong></span>
                  <span>GST: <strong>{formatINR(poTotals.gst)}</strong></span>
                  <span>Grand Total: <strong className="text-emerald-300">{formatINR(poTotals.grandTotal)}</strong></span>
                </div>

                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setShowPoModal(false)}>Cancel</Button>
                  <Button type="submit" loading={saving}>
                    {editingPo ? 'Save PO Changes' : 'Create Purchase Order'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* PO Workflow, Receiving, Verification & Status History Modal */}
      {managePo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-3xl max-h-[92vh] overflow-y-auto">
            <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <CardTitle>{managePo.poNumber}</CardTitle>
                  <Badge variant={(PO_STATUS_LABELS[managePo.status] || { variant: 'info' }).variant}>
                    {(PO_STATUS_LABELS[managePo.status] || { label: managePo.status }).label}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500">
                  Supplier: {managePo.supplier?.name} • Total: {formatINR(managePo.totalAmount)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => void openPoPdf(managePo, false)}>
                  <FileText className="h-3.5 w-3.5" /> Preview PDF
                </Button>
                <Button size="sm" variant="outline" onClick={() => void openPoPdf(managePo, true)}>
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Workflow Step Progress */}
              <div className="flex flex-wrap gap-2">
                {canAcceptPo && ['DRAFT', 'PENDING_ACCEPTANCE', 'ISSUED'].includes(managePo.status) && !managePo.acceptedAt && (
                  <Button size="sm" loading={saving} onClick={() => void handleAcceptPo(managePo)}>
                    <ShieldCheck className="h-3.5 w-3.5" /> Accept Purchase Order
                  </Button>
                )}
                {canReceive && ['ACCEPTED', 'ISSUED'].includes(managePo.status) && (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={saving}
                    onClick={() => void advancePoStatus(managePo.id, PurchaseOrderStatus.IN_TRANSIT, 'Material dispatched by supplier')}
                  >
                    <Truck className="h-3.5 w-3.5" /> Mark Dispatched / In Transit
                  </Button>
                )}
                {managePo.acceptedByName && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-800">
                    Accepted by <strong>{managePo.acceptedByName}</strong> ({String(managePo.acceptedByRole || '').replace(/_/g, ' ')}) on{' '}
                    {managePo.acceptedAt ? new Date(managePo.acceptedAt).toLocaleString('en-IN') : ''}
                  </div>
                )}
              </div>

              {/* Receive Materials (GRN) Section */}
              {canReceive && ['ACCEPTED', 'ISSUED', 'IN_TRANSIT', 'PARTIALLY_RECEIVED'].includes(managePo.status) && grnLines.length > 0 && (
                <form onSubmit={submitGrn} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                  <p className="text-sm font-semibold text-slate-900">Step 5: Record Material Receiving (GRN)</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Challan / Waybill Ref" value={grnChallan} onChange={(e) => setGrnChallan(e.target.value)} />
                    <Input label="Receiving Notes" value={grnNotes} onChange={(e) => setGrnNotes(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    {grnLines.map((gl, idx) => (
                      <div key={gl.purchaseOrderItemId} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-2.5 text-xs sm:grid-cols-12 items-end">
                        <div className="sm:col-span-4">
                          <p className="font-semibold text-slate-900">{gl.name}</p>
                          <p className="text-[11px] text-slate-500">Remaining: {gl.remaining} {gl.uom}</p>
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
                                const rej = Number(next[idx].rejectedQuantity || 0);
                                next[idx] = { ...next[idx], receivedQuantity: val, acceptedQuantity: String(Math.max(0, Number(val || 0) - rej)) };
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
                            placeholder="Optional"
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
                  </div>
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>Record Material Receipt (GRN)</Button>
                  </div>
                </form>
              )}

              {/* Material Verification & Completion Section */}
              {canReceive && ['PARTIALLY_RECEIVED', 'RECEIVED', 'UNDER_VERIFICATION'].includes(managePo.status) && (
                <div className="space-y-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Step 6 &amp; 7: Material Verification &amp; Completion
                  </p>
                  <p className="text-xs text-slate-600">
                    Inspect received quantities and quality. Purchase Orders are marked Completed only after verification is explicitly approved.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="Verification Notes"
                      placeholder="Quality & count check notes..."
                      value={verifyNotes}
                      onChange={(e) => setVerifyNotes(e.target.value)}
                    />
                    <Input
                      label="Discrepancy Report (If Any)"
                      placeholder="Shortage, damage, or specification mismatch..."
                      value={verifyDiscrepancy}
                      onChange={(e) => setVerifyDiscrepancy(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button size="sm" variant="danger" loading={saving} onClick={() => void submitVerification(false, false)}>
                      Report Discrepancy
                    </Button>
                    <Button size="sm" variant="outline" loading={saving} onClick={() => void submitVerification(true, false)}>
                      Save Verification Only
                    </Button>
                    <Button size="sm" loading={saving} onClick={() => void submitVerification(true, true)}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Verify &amp; Mark Completed
                    </Button>
                  </div>
                </div>
              )}

              {/* Status & Action Timeline */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase text-slate-500">Status &amp; Audit Timeline</p>
                <div className="space-y-1.5">
                  {(managePo.statusHistory || []).map((h: any) => (
                    <div key={h.id} className="flex items-start justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div>
                        <p className="font-semibold text-slate-800">
                          {h.action.replace(/_/g, ' ')} → <span className="text-brand-700">{h.toStatus.replace(/_/g, ' ')}</span>
                        </p>
                        {h.notes && <p className="text-slate-600">{h.notes}</p>}
                        <p className="text-[11px] text-slate-500">
                          By {h.performedByName || 'User'} ({String(h.performedByRole || '').replace(/_/g, ' ')})
                        </p>
                      </div>
                      <span className="text-[11px] text-slate-500">{new Date(h.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setManagePo(null)}>Close</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Delete / Cancel PO Confirmation Modal */}
      {deletePoTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Delete / Cancel {deletePoTarget.poNumber}</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={handleDeleteOrCancelPo} className="space-y-4">
                <p className="text-xs text-slate-600">
                  Unaccepted draft/pending POs with no stock receipts are deleted permanently. Accepted or partially received POs are safely cancelled to preserve stock traceability.
                </p>
                <Input
                  label="Reason"
                  required
                  placeholder="Enter reason for deletion or cancellation..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setDeletePoTarget(null)}>Keep PO</Button>
                  <Button type="submit" variant="danger" loading={saving}>Confirm</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* PDF Preview Modal */}
      {pdfPreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <Card className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden">
            <CardHeader className="flex flex-row items-center justify-between border-b">
              <CardTitle>Purchase Order PDF — {pdfPreview.poNumber}</CardTitle>
              <div className="flex gap-2">
                <a
                  href={pdfPreview.url}
                  download={pdfPreview.fileName}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
                <Button size="sm" variant="outline" onClick={() => setPdfPreview(null)}>Close</Button>
              </div>
            </CardHeader>
            <CardContent className="flex-1 p-0">
              <iframe src={pdfPreview.url} title={pdfPreview.poNumber} className="h-full w-full border-0" />
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
