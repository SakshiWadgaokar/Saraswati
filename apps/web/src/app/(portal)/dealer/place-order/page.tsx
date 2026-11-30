'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { formatINR } from '@erp/shared';
import { Minus, Plus, ShoppingCart, Tag, Trash2, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

function getItemStockState(item: any): {
  status: 'OUT_OF_STOCK' | 'LOW_STOCK' | 'IN_STOCK';
  avail: number | null;
} {
  const avail =
    item.availableCount !== undefined && item.availableCount !== null
      ? Number(item.availableCount)
      : item.availableQuantity !== undefined && item.availableQuantity !== null
        ? Number(item.availableQuantity)
        : null;

  if (item.stockStatus === 'OUT_OF_STOCK' || !item.inStock || (avail !== null && avail <= 0)) {
    return { status: 'OUT_OF_STOCK', avail: 0 };
  }
  if (item.stockStatus === 'LOW_STOCK' || (avail !== null && avail > 0 && avail <= 3)) {
    return { status: 'LOW_STOCK', avail };
  }
  return { status: 'IN_STOCK', avail };
}

function PlaceOrderContent() {
  const router = useRouter();
  const params = useSearchParams();
  const [items, setItems] = useState<any[]>([]);
  const [offers, setOffers] = useState<any[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<string>(params.get('offerId') || '');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<{ data: any[] }>('/inventory/items?limit=100'),
      apiRequest<any[]>('/offers/active').catch(() => []),
    ]).then(([itRes, ofRes]) => {
      setItems(itRes.data);
      setOffers(ofRes);
      if (!selectedOfferId && ofRes.length > 0 && params.get('offerId')) {
        setSelectedOfferId(params.get('offerId') || '');
      }
    });
  }, [params, selectedOfferId]);

  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;
  const discPct = selectedOffer ? Number(selectedOffer.discountPercent) : 0;

  const itemMap = new Map(items.map((i) => [i.id, i]));

  const selectedLines = Object.entries(quantities)
    .filter(([itemId, q]) => {
      const it = itemMap.get(itemId);
      if (!it) return false;
      const { status } = getItemStockState(it);
      return status !== 'OUT_OF_STOCK' && Number(q) > 0;
    })
    .map(([itemId, quantity]) => ({ itemId, quantity }));

  const totalUnits = selectedLines.reduce((acc, l) => acc + Number(l.quantity || 0), 0);

  let grossSubtotal = 0;
  let totalDiscount = 0;
  let totalGst = 0;
  for (const l of selectedLines) {
    const it = itemMap.get(l.itemId);
    if (!it) continue;
    const g = Number(l.quantity) * Number(it.standardSellPrice || 0);
    const d = (g * discPct) / 100;
    const taxable = g - d;
    const tax = (taxable * Number(it.defaultTaxRate || 0)) / 100;
    grossSubtotal += g;
    totalDiscount += d;
    totalGst += tax;
  }
  const estimatedNet = grossSubtotal - totalDiscount + totalGst;

  const updateQty = (item: any, rawValue: string) => {
    const { status, avail } = getItemStockState(item);
    if (status === 'OUT_OF_STOCK') return;
    if (rawValue === '') {
      setQuantities((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      return;
    }
    const parsed = Number(rawValue);
    if (Number.isNaN(parsed) || parsed < 0) return;
    const clamped = avail !== null && parsed > avail ? avail : parsed;
    setQuantities((prev) => ({
      ...prev,
      [item.id]: clamped > 0 ? String(clamped) : '',
    }));
  };

  const adjustQty = (item: any, delta: number) => {
    const cur = Number(quantities[item.id] || 0);
    const next = Math.max(0, cur + delta);
    updateQty(item, next === 0 ? '' : String(next));
  };

  const removeFromCart = (itemId: string) => {
    setQuantities((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (selectedLines.length === 0) {
      setError('Add at least one available product to your cart before placing an order.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: selectedLines,
          offerId: selectedOfferId || null,
          notes,
          submitImmediately: true,
        }),
      });
      setCartOpen(false);
      router.push('/dealer/orders');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header with Cart at the very start (sticky) */}
      <div className="sticky top-16 z-20 -mx-4 flex flex-col justify-between gap-3 border-b border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur sm:flex-row sm:items-center lg:-mx-8 lg:px-8">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Place New Order</h2>
          <InfoTip text="Select available products, apply active festive discounts, review your cart at the top, and submit for approval." />
        </div>
        <div className="flex items-center gap-3">
          {selectedLines.length > 0 && (
            <div className="hidden text-right text-xs sm:block">
              <p className="font-medium text-slate-600">
                {selectedLines.length} item{selectedLines.length === 1 ? '' : 's'} ({totalUnits} units)
              </p>
              <p className="font-bold text-slate-900">{formatINR(estimatedNet)}</p>
            </div>
          )}
          <Button
            type="button"
            onClick={() => setCartOpen(true)}
            variant={selectedLines.length > 0 ? 'primary' : 'outline'}
          >
            <ShoppingCart className="h-4 w-4" />
            View Cart ({selectedLines.length})
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}

      {/* Active Offers Selector */}
      {offers.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-amber-900">
              <Tag className="h-4 w-4" />
              Available Promotional Offers ({offers.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {offers.map((o) => {
              const applied = selectedOfferId === o.id;
              return (
                <div
                  key={o.id}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                    applied ? 'border-emerald-500 bg-emerald-50' : 'border-amber-200 bg-white'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="success">{Number(o.discountPercent)}% OFF</Badge>
                      <span className="font-mono text-xs font-bold text-slate-800">{o.code}</span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{o.title}</p>
                    <p className="text-xs text-slate-500">
                      {o.occasion} • Valid till {new Date(o.validTo).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant={applied ? 'secondary' : 'primary'}
                    onClick={() => setSelectedOfferId(applied ? '' : o.id)}
                  >
                    {applied ? 'Applied ✓' : 'Apply Offer'}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Product Catalog */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Available Product Catalog ({items.length})</CardTitle>
          {selectedLines.length > 0 && (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="text-xs font-semibold text-brand-600 hover:underline"
            >
              Review {selectedLines.length} item{selectedLines.length === 1 ? '' : 's'} in Cart →
            </button>
          )}
        </CardHeader>
        <CardContent className="divide-y divide-slate-100 p-0">
          {items.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">No products currently published to dealer catalog.</p>
          ) : (
            items.map((item) => {
              const { status, avail } = getItemStockState(item);
              const isOutOfStock = status === 'OUT_OF_STOCK';
              const isLowStock = status === 'LOW_STOCK';
              const currentQty = quantities[item.id] || '';
              const inCart = !isOutOfStock && Number(currentQty) > 0;
              const availLabel = avail !== null ? (Number.isInteger(avail) ? String(avail) : avail.toFixed(2)) : '';

              return (
                <div
                  key={item.id}
                  className={`flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center ${
                    isOutOfStock
                      ? 'bg-slate-50/80 opacity-60'
                      : inCart
                        ? 'bg-brand-50/30'
                        : ''
                  }`}
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={`font-semibold ${isOutOfStock ? 'text-slate-500' : 'text-slate-900'}`}>
                        {item.name}
                      </p>
                      {inCart && (
                        <Badge variant="info">In Cart: {currentQty} {item.uom.code}</Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-500">
                      {item.sku} • Rate: {formatINR(item.standardSellPrice)} / {item.uom.code}
                      {Number(item.defaultTaxRate) > 0 ? ` • GST ${Number(item.defaultTaxRate)}%` : ''}
                    </p>
                    <div className="mt-1.5">
                      {isOutOfStock ? (
                        <Badge variant="danger">Out of Stock</Badge>
                      ) : isLowStock ? (
                        <Badge variant="warning">
                          Low Stock{availLabel ? ` • Only ${availLabel} ${item.uom.code} available` : ''}
                        </Badge>
                      ) : (
                        <Badge variant="success">
                          {item.availableQuantity !== null
                            ? `In Stock: ${availLabel} ${item.uom.code}`
                            : 'In Stock'}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-slate-600">Qty ({item.uom.code}):</label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={isOutOfStock || Number(currentQty || 0) <= 0}
                        onClick={() => adjustQty(item, -1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <input
                        type="number"
                        min="0"
                        max={avail !== null ? avail : undefined}
                        step="any"
                        disabled={isOutOfStock}
                        value={isOutOfStock ? '' : currentQty}
                        onChange={(e) => updateQty(item, e.target.value)}
                        placeholder={isOutOfStock ? 'N/A' : '0'}
                        className="w-20 rounded-lg border border-slate-300 px-2.5 py-1.5 text-center text-sm disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                      />
                      <button
                        type="button"
                        disabled={isOutOfStock || (avail !== null && Number(currentQty || 0) >= avail)}
                        onClick={() => adjustQty(item, 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Clickable Cart Modal / Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setCartOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-brand-600" />
                <h3 className="text-lg font-bold text-slate-900">
                  Order Cart ({selectedLines.length} item{selectedLines.length === 1 ? '' : 's'})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close cart"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {selectedLines.length === 0 ? (
                <div className="py-12 text-center">
                  <ShoppingCart className="mx-auto h-10 w-10 text-slate-300" />
                  <p className="mt-3 text-sm font-medium text-slate-700">Your cart is empty</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Enter quantities for available products in the catalog to add them here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {selectedLines.map((line) => {
                      const it = itemMap.get(line.itemId);
                      if (!it) return null;
                      const { avail } = getItemStockState(it);
                      const lineGross = Number(line.quantity) * Number(it.standardSellPrice || 0);
                      return (
                        <div key={line.itemId} className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">{it.name}</p>
                            <p className="text-xs text-slate-500">
                              {it.sku} • {formatINR(it.standardSellPrice)} / {it.uom.code}
                              {Number(it.defaultTaxRate) > 0 ? ` • GST ${Number(it.defaultTaxRate)}%` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => adjustQty(it, -1)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-700 hover:bg-slate-100"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <input
                                type="number"
                                min="0"
                                max={avail !== null ? avail : undefined}
                                step="any"
                                value={line.quantity}
                                onChange={(e) => updateQty(it, e.target.value)}
                                className="w-16 rounded border border-slate-300 px-2 py-1 text-center text-xs font-medium"
                              />
                              <button
                                type="button"
                                disabled={avail !== null && Number(line.quantity) >= avail}
                                onClick={() => adjustQty(it, 1)}
                                className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="w-24 text-right text-sm font-semibold text-slate-900">
                              {formatINR(lineGross)}
                            </p>
                            <button
                              type="button"
                              onClick={() => removeFromCart(line.itemId)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              title="Remove item"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Summary Breakdown */}
                  <div className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">Gross Subtotal:</span>
                      <span className="font-medium">{formatINR(grossSubtotal)}</span>
                    </div>
                    {selectedOffer && (
                      <div className="flex justify-between text-emerald-700">
                        <span>
                          {selectedOffer.occasion} Offer ({selectedOffer.code} — {discPct}% OFF):
                        </span>
                        <span className="font-semibold">-{formatINR(totalDiscount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-600">Estimated GST:</span>
                      <span className="font-medium">{formatINR(totalGst)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                      <span>Estimated Order Total:</span>
                      <span>{formatINR(estimatedNet)}</span>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700">Order Notes (Optional)</label>
                    <textarea
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Delivery instructions or remarks..."
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4">
              <Button type="button" variant="outline" onClick={() => setCartOpen(false)}>
                Continue Browsing
              </Button>
              <Button
                type="button"
                loading={submitting}
                disabled={selectedLines.length === 0}
                onClick={() => void handleSubmit()}
              >
                <ShoppingCart className="h-4 w-4" />
                Submit Order ({selectedLines.length} item{selectedLines.length === 1 ? '' : 's'})
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function DealerPlaceOrderPage() {
  return (
    <Suspense fallback={<div className="text-sm text-slate-500">Loading order form...</div>}>
      <PlaceOrderContent />
    </Suspense>
  );
}
