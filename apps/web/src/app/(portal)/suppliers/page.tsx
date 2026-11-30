'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, SUPPLIER_SUPPLY_CATEGORIES } from '@erp/shared';
import { Eye, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

const EMPTY_FORM = {
  name: '',
  contactPerson: '',
  mobile: '',
  email: '',
  address: '',
  gstin: '',
  paymentTermsDays: '30',
  supplyCategories: [] as string[],
};

export default function SuppliersPage() {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.SUPPLIERS_MANAGE);

  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<any | null>(null);
  const [profileSupplier, setProfileSupplier] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [customCategory, setCustomCategory] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '100', ...(search ? { search } : {}) });
      const res = await apiRequest<{ data: any[] }>(`/purchasing/suppliers?${qs}`);
      setSuppliers(res.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleCategory = (cat: string) => {
    setForm((prev) => {
      const exists = prev.supplyCategories.includes(cat);
      return {
        ...prev,
        supplyCategories: exists
          ? prev.supplyCategories.filter((c) => c !== cat)
          : [...prev.supplyCategories, cat],
      };
    });
  };

  const addCustomCategory = () => {
    const val = customCategory.trim();
    if (!val) return;
    if (!form.supplyCategories.includes(val)) {
      setForm((prev) => ({ ...prev, supplyCategories: [...prev.supplyCategories, val] }));
    }
    setCustomCategory('');
  };

  const openCreate = () => {
    setEditingSupplier(null);
    setForm(EMPTY_FORM);
    setCustomCategory('');
    setError(null);
    setShowModal(true);
  };

  const openEdit = (s: any) => {
    setEditingSupplier(s);
    setForm({
      name: s.name || '',
      contactPerson: s.contactPerson || '',
      mobile: s.mobile || '',
      email: s.email || '',
      address: s.address || '',
      gstin: s.gstin || '',
      paymentTermsDays: String(s.paymentTermsDays ?? 30),
      supplyCategories: Array.isArray(s.supplyCategories) ? s.supplyCategories : [],
    });
    setCustomCategory('');
    setError(null);
    setShowModal(true);
  };

  const saveSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const payload = {
        ...form,
        paymentTermsDays: Number(form.paymentTermsDays || 30),
        supplyCategories: form.supplyCategories,
      };
      if (editingSupplier) {
        await apiRequest(`/purchasing/suppliers/${editingSupplier.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(`Supplier "${form.name}" updated.`);
      } else {
        await apiRequest('/purchasing/suppliers', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setFeedback(`Supplier "${form.name}" registered.`);
      }
      setShowModal(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save supplier.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string }>(`/purchasing/suppliers/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setFeedback(res.message || 'Supplier updated.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete supplier.');
    } finally {
      setSaving(false);
    }
  };

  const allCategoriesInUse = Array.from(
    new Set([
      ...SUPPLIER_SUPPLY_CATEGORIES,
      ...suppliers.flatMap((s) => (Array.isArray(s.supplyCategories) ? s.supplyCategories : [])),
    ]),
  );

  const visibleSuppliers = categoryFilter
    ? suppliers.filter((s) => Array.isArray(s.supplyCategories) && s.supplyCategories.includes(categoryFilter))
    : suppliers;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Supplier Management</h2>
          <InfoTip text="Track suppliers, what materials they supply, payment terms, and purchase order history." />
        </div>
        {canManage && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Supplier
          </Button>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {feedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>}

      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle>Registered Suppliers ({visibleSuppliers.length})</CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
            >
              <option value="">All Supply Categories</option>
              {allCategoriesInUse.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier..."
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
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Supplied Materials</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">GSTIN / Terms</th>
                  <th className="px-4 py-3 text-right">POs</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">Loading suppliers...</td></tr>
                ) : visibleSuppliers.length === 0 ? (
                  <tr><td colSpan={6} className="p-8 text-center text-slate-500">No suppliers match your filter.</td></tr>
                ) : (
                  visibleSuppliers.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <p className="font-semibold text-slate-900">{s.name}</p>
                          {!s.isActive && <Badge variant="danger">Inactive</Badge>}
                        </div>
                        <p className="font-mono text-xs text-slate-500">{s.supplierCode}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        {Array.isArray(s.supplyCategories) && s.supplyCategories.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {s.supplyCategories.map((cat: string) => (
                              <Badge key={cat} variant="info">{cat}</Badge>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">Not specified</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-medium text-slate-800">{s.contactPerson || '-'}</p>
                        <p className="text-slate-500">{s.mobile}{s.email ? ` • ${s.email}` : ''}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-mono text-slate-700">{s.gstin || '-'}</p>
                        <p className="text-slate-500">Net {s.paymentTermsDays} Days</p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium">{s._count?.purchaseOrders ?? 0}</td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => setProfileSupplier(s)} title="View Supplier Profile">
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          {canManage && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => openEdit(s)}>
                                <Pencil className="h-3.5 w-3.5" /> Edit
                              </Button>
                              <Button size="sm" variant="danger" onClick={() => setDeleteTarget(s)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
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

      {/* Supplier Profile Modal */}
      {profileSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>{profileSupplier.name}</CardTitle>
                <p className="font-mono text-xs text-slate-500">{profileSupplier.supplierCode}</p>
              </div>
              <Badge variant={profileSupplier.isActive ? 'success' : 'danger'}>
                {profileSupplier.isActive ? 'Active' : 'Inactive'}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">What does this supplier supply?</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {profileSupplier.supplyCategories?.length ? (
                    profileSupplier.supplyCategories.map((cat: string) => (
                      <Badge key={cat} variant="info">{cat}</Badge>
                    ))
                  ) : (
                    <span className="text-xs text-slate-400">No supply categories specified yet.</span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                <div><p className="text-slate-500">Contact Person</p><p className="font-medium">{profileSupplier.contactPerson || '-'}</p></div>
                <div><p className="text-slate-500">Mobile</p><p className="font-medium">{profileSupplier.mobile}</p></div>
                <div><p className="text-slate-500">Email</p><p className="font-medium">{profileSupplier.email || '-'}</p></div>
                <div><p className="text-slate-500">GSTIN</p><p className="font-mono font-medium">{profileSupplier.gstin || '-'}</p></div>
                <div><p className="text-slate-500">Payment Terms</p><p className="font-medium">Net {profileSupplier.paymentTermsDays} Days</p></div>
                <div><p className="text-slate-500">Purchase Orders</p><p className="font-medium">{profileSupplier._count?.purchaseOrders ?? 0}</p></div>
                <div className="col-span-2"><p className="text-slate-500">Address</p><p className="font-medium">{profileSupplier.address || '-'}</p></div>
              </div>
              <div className="flex justify-end gap-2">
                {canManage && (
                  <Button variant="outline" onClick={() => { setProfileSupplier(null); openEdit(profileSupplier); }}>
                    Edit Supplier
                  </Button>
                )}
                <Button onClick={() => setProfileSupplier(null)}>Close</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Create / Edit Supplier Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <CardHeader>
              <CardTitle>{editingSupplier ? `Edit Supplier — ${editingSupplier.supplierCode}` : 'Register Supplier'}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveSupplier} className="grid gap-3 sm:grid-cols-2">
                <Input label="Supplier Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                <Input label="Contact Person" value={form.contactPerson} onChange={(e) => setForm({ ...form, contactPerson: e.target.value })} />
                <Input label="Mobile" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
                <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                <Input label="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
                <Input label="Payment Terms (Days)" type="number" min="0" max="365" value={form.paymentTermsDays} onChange={(e) => setForm({ ...form, paymentTermsDays: e.target.value })} />
                <div className="sm:col-span-2">
                  <Input label="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
                </div>

                {/* What does this supplier supply? */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:col-span-2">
                  <label className="block text-sm font-semibold text-slate-800">
                    What does this supplier supply?
                  </label>
                  <p className="text-xs text-slate-500">
                    Select one or more material categories supplied by this vendor (or add a custom category).
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {SUPPLIER_SUPPLY_CATEGORIES.map((cat) => {
                      const active = form.supplyCategories.includes(cat);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'border-brand-600 bg-brand-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}{cat}
                        </button>
                      );
                    })}
                  </div>
                  {form.supplyCategories.filter((c) => !(SUPPLIER_SUPPLY_CATEGORIES as readonly string[]).includes(c)).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {form.supplyCategories
                        .filter((c) => !(SUPPLIER_SUPPLY_CATEGORIES as readonly string[]).includes(c))
                        .map((cat) => (
                          <span
                            key={cat}
                            className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-800"
                          >
                            {cat}
                            <button type="button" onClick={() => toggleCategory(cat)}>
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <input
                      value={customCategory}
                      onChange={(e) => setCustomCategory(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomCategory();
                        }
                      }}
                      placeholder="Add custom supply category (e.g. Stainless Sheets)..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                    />
                    <Button type="button" size="sm" variant="outline" onClick={addCustomCategory}>
                      Add
                    </Button>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                  <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
                  <Button type="submit" loading={saving}>{editingSupplier ? 'Save Changes' : 'Save Supplier'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Delete / Deactivate Supplier</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-600">
                Are you sure you want to remove <strong>{deleteTarget.name}</strong> ({deleteTarget.supplierCode})?
                If this supplier has existing Purchase Orders or invoices, they will be safely deactivated instead of permanently deleted.
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setDeleteTarget(null)}>Cancel</Button>
                <Button variant="danger" loading={saving} onClick={() => void confirmDelete()}>Confirm</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
