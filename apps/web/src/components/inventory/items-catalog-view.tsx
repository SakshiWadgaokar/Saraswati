'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ItemType, PERMISSIONS, formatINR } from '@erp/shared';
import { FolderPlus, Layers, Package, Pencil, Plus, Search } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

export function ItemsCatalogView({ fixedType, title }: { fixedType?: string; title: string }) {
  const { can } = useAuth();
  const canWrite = can(PERMISSIONS.ITEMS_WRITE);
  const isRawMaterials = fixedType === ItemType.RAW_MATERIAL;

  const [items, setItems] = useState<any[]>([]);
  const [uoms, setUoms] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState(fixedType || '');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    sku: '',
    productCode: '',
    name: '',
    description: '',
    itemType: fixedType || ItemType.FINISHED_GOOD,
    categoryId: '',
    uomId: '',
    hsnSacCode: '',
    standardSellPrice: '0.00',
    standardCost: '0',
    defaultTaxRate: '18',
    minStockLevel: '5',
    reorderLevel: '15',
    initialStock: '10',
    stockLocationId: '',
    visibleToDealers: !isRawMaterials,
  });

  const [editForm, setEditForm] = useState({
    sku: '',
    productCode: '',
    name: '',
    description: '',
    categoryId: '',
    uomId: '',
    hsnSacCode: '',
    standardSellPrice: '0.00',
    standardCost: '0',
    defaultTaxRate: '0',
    minStockLevel: '0',
    reorderLevel: '0',
    addStockQuantity: '',
    stockLocationId: '',
    visibleToDealers: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '100',
        ...(search ? { search } : {}),
        ...(typeFilter ? { itemType: typeFilter } : {}),
      });
      const [itemRes, uomRes, catRes, locRes] = await Promise.all([
        apiRequest<{ data: any[] }>(`/inventory/items?${qs}`),
        apiRequest<any[]>('/inventory/uoms'),
        apiRequest<any[]>('/inventory/categories'),
        apiRequest<any[]>('/inventory/locations').catch(() => []),
      ]);
      setItems(itemRes.data);
      setUoms(uomRes);
      setCategories(catRes);
      setLocations(locRes);
      const defaultLoc =
        locRes.find((l) => l.locationType === 'MAIN_WAREHOUSE')?.id || locRes[0]?.id || '';
      setForm((f) => ({
        ...f,
        uomId: f.uomId || uomRes.find((u) => u.code === (isRawMaterials ? 'KG' : 'NOS'))?.id || uomRes[0]?.id || '',
        categoryId: f.categoryId || catRes[0]?.id || '',
        stockLocationId: f.stockLocationId || defaultLoc,
      }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load items.');
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, isRawMaterials]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keyboard shortcuts: Alt+N to open Add modal, Escape to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowCreate(false);
        setEditingItem(null);
        setAddingCategory(false);
        return;
      }
      if (canWrite && e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setShowCreate(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canWrite]);

  const handleQuickCreateCategory = async () => {
    if (!newCategoryName.trim()) return;
    setError(null);
    try {
      const cat = await apiRequest<any>('/inventory/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCategoryName.trim(),
          itemType: form.itemType || ItemType.FINISHED_GOOD,
        }),
      });
      setCategories((prev) => [...prev, cat].sort((a, b) => a.name.localeCompare(b.name)));
      setForm((f) => ({ ...f, categoryId: cat.id }));
      setNewCategoryName('');
      setAddingCategory(false);
      setFeedback(`Category "${cat.name}" added and selected.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create category.');
    }
  };

  const submitCreate = async (keepOpen: boolean) => {
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const created = await apiRequest<any>('/inventory/items', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          itemType: isRawMaterials ? ItemType.RAW_MATERIAL : form.itemType,
          sku: form.sku.trim() ? form.sku.trim().toUpperCase() : null,
          productCode: form.productCode.trim() ? form.productCode.trim().toUpperCase() : null,
          name: form.name.trim(),
          description: form.description.trim() || null,
          categoryId: isRawMaterials ? null : form.categoryId || null,
          hsnSacCode: form.hsnSacCode.trim() || null,
          standardSellPrice: isRawMaterials ? '0.00' : Number(form.standardSellPrice || 0).toFixed(2),
          standardCost: String(Number(form.standardCost || 0)),
          defaultTaxRate: Number(form.defaultTaxRate) || 0,
          initialStock: form.initialStock === '' ? '10' : String(Number(form.initialStock || 0)),
          stockLocationId: form.stockLocationId || null,
          visibleToDealers: isRawMaterials ? false : form.visibleToDealers,
        }),
      });
      const qtyVal = form.initialStock === '' ? 10 : Number(form.initialStock || 0);
      const uomLabel = created.uom?.code || selectedCreateUomCode;
      const addedStockMsg =
        qtyVal > 0
          ? ` with ${qtyVal} ${uomLabel} opening stock (Purchase Cost: ${formatINR(qtyVal * Number(form.standardCost || 0))})`
          : '';
      const codeLabel = created.sku ? ` (${created.sku})` : created.productCode ? ` (${created.productCode})` : '';
      setFeedback(`${isRawMaterials ? 'Raw material' : 'Product'} "${created.name}"${codeLabel} added${addedStockMsg}.`);
      await load();
      if (keepOpen) {
        setForm((f) => ({
          ...f,
          sku: '',
          productCode: '',
          name: '',
          description: '',
          standardSellPrice: '0.00',
          standardCost: '0',
          initialStock: '10',
        }));
      } else {
        setShowCreate(false);
        setForm((f) => ({ ...f, sku: '', productCode: '', name: '', description: '', initialStock: '10' }));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create item.');
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (item: any) => {
    setError(null);
    setFeedback(null);
    setEditingItem(item);
    const defaultLoc =
      locations.find((l) => l.locationType === 'MAIN_WAREHOUSE')?.id || locations[0]?.id || '';
    setEditForm({
      sku: item.sku || '',
      productCode: item.productCode || '',
      name: item.name || '',
      description: item.description || '',
      categoryId: item.categoryId || '',
      uomId: item.uomId || item.uom?.id || '',
      hsnSacCode: item.hsnSacCode || '',
      standardSellPrice: Number(item.standardSellPrice || 0).toFixed(2),
      standardCost: String(Number(item.standardCost || 0)),
      defaultTaxRate: String(Number(item.defaultTaxRate || 0)),
      minStockLevel: String(Number(item.minStockLevel || 0)),
      reorderLevel: String(Number(item.reorderLevel || 0)),
      addStockQuantity: '',
      stockLocationId: defaultLoc,
      visibleToDealers: Boolean(item.visibleToDealers),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setError(null);
    setSaving(true);
    try {
      await apiRequest(`/inventory/items/${editingItem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          sku: editForm.sku.trim() ? editForm.sku.trim().toUpperCase() : null,
          productCode: editForm.productCode.trim() ? editForm.productCode.trim().toUpperCase() : null,
          name: editForm.name,
          description: editForm.description || null,
          categoryId: editForm.categoryId || null,
          uomId: editForm.uomId || undefined,
          hsnSacCode: editForm.hsnSacCode || null,
          standardSellPrice: isRawMaterials ? '0.00' : Number(editForm.standardSellPrice || 0).toFixed(2),
          standardCost: String(Number(editForm.standardCost || 0)),
          defaultTaxRate: Number(editForm.defaultTaxRate || 0),
          minStockLevel: String(Number(editForm.minStockLevel || 0)),
          reorderLevel: String(Number(editForm.reorderLevel || 0)),
          ...(Number(editForm.addStockQuantity || 0) > 0
            ? {
              addStockQuantity: String(Number(editForm.addStockQuantity)),
              stockLocationId: editForm.stockLocationId || null,
            }
            : {}),
          visibleToDealers: isRawMaterials ? false : editForm.visibleToDealers,
        }),
      });
      setFeedback(`Saved changes for ${editForm.name}${editForm.sku ? ` (${editForm.sku})` : ''}.`);
      setEditingItem(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const filteredItems = categoryFilter
    ? items.filter((it) => it.categoryId === categoryFilter)
    : items;

  const selectedCreateUomCode =
    uoms.find((u) => u.id === form.uomId)?.code || (isRawMaterials ? 'KG' : 'NOS');
  const selectedEditUomCode =
    uoms.find((u) => u.id === editForm.uomId)?.code || editingItem?.uom?.code || (isRawMaterials ? 'KG' : 'NOS');
  const createTotalPurchaseCost = Number(form.initialStock || 0) * Number(form.standardCost || 0);
  const createGstAmount = (createTotalPurchaseCost * Number(form.defaultTaxRate || 0)) / 100;
  const editAddStockCost = Number(editForm.addStockQuantity || 0) * Number(editForm.standardCost || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
          <InfoTip
            text={`Owner & Inventory Manager can add ${isRawMaterials ? 'raw materials' : 'products'} (Shortcut: Alt+N), create new categories, and edit Cost Price, Selling Price, HSN, and GST %.`}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <Link
              href="/items"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${!isRawMaterials ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Package className="h-3.5 w-3.5" /> Products
            </Link>
            <Link
              href="/items/raw-materials"
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${isRawMaterials ? 'bg-brand-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
            >
              <Layers className="h-3.5 w-3.5" /> Raw Materials
            </Link>
          </div>
          {canWrite && (
            <Button onClick={() => setShowCreate(true)}>
              <Plus className="h-4 w-4" /> {isRawMaterials ? 'Add Raw Material' : 'Add Product'}
            </Button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle>{title} ({filteredItems.length})</CardTitle>
          <div className="flex flex-wrap gap-2">
            {!isRawMaterials && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            )}
            {!fixedType && (
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">All Item Types</option>
                {Object.values(ItemType).map((t) => (
                  <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
                ))}
              </select>
            )}
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU or name..."
                className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">{isRawMaterials ? 'Raw Material / Code' : 'SKU / Name'}</th>
                  <th className="px-4 py-3">{isRawMaterials ? 'HSN' : 'Category / HSN'}</th>
                  <th className="px-4 py-3 text-right">{isRawMaterials ? 'Purchase Cost' : 'Cost Price'}</th>
                  {!isRawMaterials && <th className="px-4 py-3 text-right">Selling Price</th>}
                  <th className="px-4 py-3 text-right">GST</th>
                  <th className="px-4 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={isRawMaterials ? 6 : 7} className="p-8 text-center text-slate-500">Loading...</td></tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={isRawMaterials ? 6 : 7} className="p-8 text-center text-slate-500">
                      {isRawMaterials ? 'No raw materials added yet. Click "Add Raw Material" to add one.' : 'No products match your filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{item.name}</p>
                        <p className="font-mono text-xs text-slate-500">
                          {[item.sku, item.productCode].filter(Boolean).join(' / ') || (isRawMaterials ? 'No code' : '-')}
                          {item.description ? ` • ${item.description}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {!isRawMaterials && item.category?.name && <Badge variant="info">{item.category.name}</Badge>}
                          <Badge>{item.hsnSacCode ? `HSN ${item.hsnSacCode}` : item.itemType.replace(/_/g, ' ')}</Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-slate-900">
                        {formatINR(item.standardCost)}
                        {isRawMaterials && item.uom?.code ? (
                          <span className="text-xs font-normal text-slate-500"> / {item.uom.code}</span>
                        ) : null}
                      </td>
                      {!isRawMaterials && (
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">{formatINR(item.standardSellPrice)}</td>
                      )}
                      <td className="px-4 py-3 text-right font-medium text-slate-700">
                        {item.defaultTaxRate != null ? `${Number(item.defaultTaxRate)}%` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-medium">
                        {Number(item.totalAvailable ?? item.availableQuantity ?? 0)} {item.uom.code}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canWrite && (
                          <Button size="sm" variant="outline" onClick={() => openEditModal(item)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add Product / Raw Material Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-2xl">
            <CardHeader>
              <CardTitle>{isRawMaterials ? 'Add Raw Material' : 'Add New Product to Catalog'}</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitCreate(false);
                }}
                className="grid gap-3 sm:grid-cols-2"
              >
                <Input
                  label={isRawMaterials ? 'Raw Material Name' : 'Product Name'}
                  required
                  placeholder={isRawMaterials ? 'e.g. SS 304 Stainless Sheet' : 'e.g. Pro Double Milking Machine'}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
                <Input
                  label={isRawMaterials ? 'SKU (Optional)' : 'SKU / Product Code'}
                  required={!isRawMaterials}
                  placeholder={isRawMaterials ? 'Optional — leave blank if not used' : 'e.g. MM-PRO-007'}
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                />
                {isRawMaterials && (
                  <Input
                    label="Product Code (Optional)"
                    placeholder="Optional — leave blank if not used"
                    value={form.productCode}
                    onChange={(e) => setForm({ ...form, productCode: e.target.value })}
                  />
                )}
                <div className="sm:col-span-2">
                  <Input label="Description / Variant Details" placeholder="e.g. Grade, specification or model details" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>

                {/* Category + Inline New Category (Products only — hidden for Raw Materials) */}
                {!isRawMaterials && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="block text-sm font-medium text-slate-700">Category</label>
                      <button
                        type="button"
                        onClick={() => setAddingCategory((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                      >
                        <FolderPlus className="h-3.5 w-3.5" /> New Category
                      </button>
                    </div>
                    {addingCategory ? (
                      <div className="flex gap-1.5">
                        <input
                          value={newCategoryName}
                          onChange={(e) => setNewCategoryName(e.target.value)}
                          placeholder="Category name..."
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                        />
                        <Button type="button" size="sm" onClick={handleQuickCreateCategory}>Add</Button>
                      </div>
                    ) : (
                      <select
                        value={form.categoryId}
                        onChange={(e) => setForm({ ...form, categoryId: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Uncategorized</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                  </div>
                )}

                {isRawMaterials || fixedType === ItemType.FINISHED_GOOD ? (
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Unit (UoM) *</label>
                    <select value={form.uomId} onChange={(e) => setForm({ ...form, uomId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                      {uoms.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                    </select>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Item Type *</label>
                      <select value={form.itemType} onChange={(e) => setForm({ ...form, itemType: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                        {Object.values(ItemType)
                          .filter((t) => t !== ItemType.RAW_MATERIAL)
                          .map((t) => <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Unit (UoM) *</label>
                      <select value={form.uomId} onChange={(e) => setForm({ ...form, uomId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm">
                        {uoms.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                <Input
                  label={isRawMaterials ? `Purchase Cost (INR / ${selectedCreateUomCode})` : 'Cost Price (INR)'}
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={form.standardCost}
                  onChange={(e) => setForm({ ...form, standardCost: e.target.value })}
                />
                {!isRawMaterials && (
                  <Input
                    label="Selling Price (INR)"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={form.standardSellPrice}
                    onChange={(e) => setForm({ ...form, standardSellPrice: e.target.value })}
                  />
                )}
                <Input label="GST Rate (%)" type="number" step="0.01" min="0" max="100" value={form.defaultTaxRate} onChange={(e) => setForm({ ...form, defaultTaxRate: e.target.value })} />
                <Input label="HSN / SAC Code" value={form.hsnSacCode} onChange={(e) => setForm({ ...form, hsnSacCode: e.target.value })} />
                <Input label={`Minimum Stock Level (${selectedCreateUomCode})`} type="number" step="any" min="0" required value={form.minStockLevel} onChange={(e) => setForm({ ...form, minStockLevel: e.target.value })} />
                <Input label={`Reorder Level (${selectedCreateUomCode})`} type="number" step="any" min="0" required value={form.reorderLevel} onChange={(e) => setForm({ ...form, reorderLevel: e.target.value })} />

                <Input
                  label={isRawMaterials ? `Quantity Added (${selectedCreateUomCode})` : 'Available / Opening Stock Qty'}
                  type="number"
                  step="any"
                  min="0"
                  placeholder={isRawMaterials ? `e.g. 50 (${selectedCreateUomCode})` : 'e.g. 50'}
                  value={form.initialStock}
                  onChange={(e) => setForm({ ...form, initialStock: e.target.value })}
                />
                <div>
                  <label className="block text-sm font-medium text-slate-700">Stock Warehouse / Location</label>
                  <select
                    value={form.stockLocationId}
                    onChange={(e) => setForm({ ...form, stockLocationId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                {isRawMaterials && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs text-white sm:col-span-2">
                    <span>
                      Adding: <strong>{Number(form.initialStock || 0)} {selectedCreateUomCode}</strong> @{' '}
                      <strong>{formatINR(form.standardCost || 0)} / {selectedCreateUomCode}</strong>
                    </span>
                    <span>
                      Purchase Cost: <strong className="text-emerald-300">{formatINR(createTotalPurchaseCost)}</strong>
                      {createGstAmount > 0 && (
                        <> (Incl. GST: <strong className="text-amber-300">{formatINR(createTotalPurchaseCost + createGstAmount)}</strong>)</>
                      )}
                    </span>
                  </div>
                )}

                {!isRawMaterials && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                    <input type="checkbox" checked={form.visibleToDealers} onChange={(e) => setForm({ ...form, visibleToDealers: e.target.checked })} />
                    Visible in Dealer Portal catalog for ordering
                  </label>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2 sm:col-span-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel (Esc)</Button>
                  <Button
                    type="button"
                    variant="secondary"
                    loading={saving}
                    onClick={() => void submitCreate(true)}
                  >
                    Save & Add Another
                  </Button>
                  <Button type="submit" loading={saving}>Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle>Edit — {editingItem.name}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveEdit} className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Input label={isRawMaterials ? 'Raw Material Name' : 'Product Name'} required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
                </div>
                <Input
                  label={isRawMaterials ? 'SKU (Optional)' : 'SKU'}
                  required={!isRawMaterials}
                  value={editForm.sku}
                  onChange={(e) => setEditForm({ ...editForm, sku: e.target.value })}
                />
                <Input
                  label="Product Code (Optional)"
                  value={editForm.productCode}
                  onChange={(e) => setEditForm({ ...editForm, productCode: e.target.value })}
                />
                {!isRawMaterials && (
                  <div className="sm:col-span-2">
                    <label className="block text-sm font-medium text-slate-700">Category</label>
                    <select value={editForm.categoryId} onChange={(e) => setEditForm({ ...editForm, categoryId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      <option value="">Uncategorized</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-slate-700">Unit (UoM) *</label>
                  <select value={editForm.uomId} onChange={(e) => setEditForm({ ...editForm, uomId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    {uoms.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
                  </select>
                </div>
                <Input
                  label={isRawMaterials ? `Purchase Cost (INR / ${selectedEditUomCode})` : 'Cost Price (INR)'}
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={editForm.standardCost}
                  onChange={(e) => setEditForm({ ...editForm, standardCost: e.target.value })}
                />
                {!isRawMaterials && (
                  <Input
                    label="Selling Price (INR)"
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={editForm.standardSellPrice}
                    onChange={(e) => setEditForm({ ...editForm, standardSellPrice: e.target.value })}
                  />
                )}
                <Input label="GST Rate (%)" type="number" step="0.01" min="0" max="100" required hint="Splits into CGST/SGST (intra-state) or IGST (inter-state)" value={editForm.defaultTaxRate} onChange={(e) => setEditForm({ ...editForm, defaultTaxRate: e.target.value })} />
                <Input label="HSN / SAC Code" value={editForm.hsnSacCode} onChange={(e) => setEditForm({ ...editForm, hsnSacCode: e.target.value })} />
                <Input label={`Min Stock Level (${selectedEditUomCode})`} type="number" step="any" min="0" value={editForm.minStockLevel} onChange={(e) => setEditForm({ ...editForm, minStockLevel: e.target.value })} />
                <Input label={`Reorder Level (${selectedEditUomCode})`} type="number" step="any" min="0" value={editForm.reorderLevel} onChange={(e) => setEditForm({ ...editForm, reorderLevel: e.target.value })} />

                <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">Current Available Stock</span>
                    <span className="font-bold text-emerald-700">
                      {Number(editingItem.totalAvailable ?? editingItem.availableQuantity ?? 0)} {selectedEditUomCode}
                    </span>
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Input
                      label={`Add Stock Qty (${selectedEditUomCode})`}
                      type="number"
                      step="any"
                      min="0"
                      placeholder={`0 ${selectedEditUomCode}`}
                      value={editForm.addStockQuantity}
                      onChange={(e) => setEditForm({ ...editForm, addStockQuantity: e.target.value })}
                    />
                    <div>
                      <label className="block text-sm font-medium text-slate-700">Add Into Warehouse</label>
                      <select
                        value={editForm.stockLocationId}
                        onChange={(e) => setEditForm({ ...editForm, stockLocationId: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        {locations.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  {isRawMaterials && Number(editForm.addStockQuantity || 0) > 0 && (
                    <p className="mt-2 text-xs font-medium text-slate-700">
                      Added Stock Purchase Cost: <strong className="text-brand-700">{formatINR(editAddStockCost)}</strong>{' '}
                      ({Number(editForm.addStockQuantity)} {selectedEditUomCode} × {formatINR(editForm.standardCost || 0)}/{selectedEditUomCode})
                    </p>
                  )}
                </div>
                {!isRawMaterials && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 sm:col-span-2">
                    <input type="checkbox" checked={editForm.visibleToDealers} onChange={(e) => setEditForm({ ...editForm, visibleToDealers: e.target.checked })} />
                    Visible in Dealer Portal catalog
                  </label>
                )}
                <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                  <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>Cancel</Button>
                  <Button type="submit" loading={saving}>Save</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
