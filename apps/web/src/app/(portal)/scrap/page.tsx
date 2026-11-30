'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, ScrapCategory, formatINR } from '@erp/shared';
import { Check, Plus, Recycle } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

export default function ScrapManagementPage() {
  const { can } = useAuth();
  const [records, setRecords] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [items, setItems] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [jobCards, setJobCards] = useState<any[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'COSTING' | 'SOLD'>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [form, setForm] = useState({
    itemId: '',
    quantity: '',
    category: ScrapCategory.PRODUCTION_WASTE,
    reason: '',
    jobCardId: '',
    locationId: '',
    estimatedValue: '0.00',
  });

  const load = useCallback(async () => {
    const [sRes, sumRes, itemRes, locRes, jcRes] = await Promise.all([
      apiRequest<{ data: any[] }>('/scrap?limit=50'),
      apiRequest<any>('/scrap/summary'),
      apiRequest<{ data: any[] }>('/inventory/items?limit=100'),
      apiRequest<any[]>('/inventory/locations'),
      apiRequest<{ data: any[] }>('/job-cards?limit=50').catch(() => ({ data: [] })),
    ]);
    setRecords(sRes.data);
    setSummary(sumRes);
    setItems(itemRes.data);
    setLocations(locRes);
    setJobCards(jcRes.data);

    const scrapLoc = locRes.find((l) => l.locationType === 'SCRAP_STORAGE') || locRes[0];
    setForm((f) => ({
      ...f,
      itemId: f.itemId || itemRes.data[0]?.id || '',
      locationId: f.locationId || scrapLoc?.id || '',
    }));
  }, []);

  useEffect(() => { void load(); }, [load]);

  const recordScrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest<any>('/scrap', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          jobCardId: form.jobCardId || null,
        }),
      });
      setShowCreate(false);
      setForm((f) => ({ ...f, quantity: '', reason: '', estimatedValue: '0.00' }));
      setFeedback(`Scrap recorded with unique ID: ${res.scrapCode}`);
      await load();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Unable to record scrap.');
    }
  };

  const verifyScrap = async (s: any, approved: boolean) => {
    const scrapLoc = locations.find((l) => l.locationType === 'SCRAP_STORAGE')?.id;
    await apiRequest(`/scrap/${s.id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ approved, scrapStorageLocationId: scrapLoc }),
    });
    setFeedback(approved ? `${s.scrapCode} verified and added to Scrap Inventory.` : `${s.scrapCode} rejected.`);
    await load();
  };

  const disposeScrap = async (s: any) => {
    const type = window.prompt('Disposal type (SOLD, REUSED, or DISPOSED):', 'SOLD')?.toUpperCase();
    if (!type || !['SOLD', 'REUSED', 'DISPOSED'].includes(type)) return;
    const saleVal = type === 'SOLD' ? window.prompt('Scrap sold price (INR):', '0.00') || '0.00' : '0.00';
    try {
      await apiRequest(`/scrap/${s.id}/dispose`, {
        method: 'POST',
        body: JSON.stringify({
          disposalType: type,
          quantity: String(s.remainingQuantity),
          saleValue: saleVal,
        }),
      });
      setFeedback(`${s.scrapCode} marked ${type}.`);
      await load();
    } catch (err) {
      setFeedback(err instanceof ApiError ? err.message : 'Disposal failed.');
    }
  };

  const visibleRecords = records.filter((r) => {
    if (statusFilter === 'SOLD') return r.status === 'SOLD' || Number(r.realizedValue) > 0;
    if (statusFilter === 'COSTING') return Number(r.estimatedValue) > 0;
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Scrap & Waste Management</h2>
          <InfoTip text="Track total scrapped quantity, scrap costing, and scrap sold value. Click any KPI card to filter the registry." />
        </div>
        {can(PERMISSIONS.SCRAP_RECORD) && (
          <Button onClick={() => setShowCreate(true)}><Plus className="h-4 w-4" /> Log Scrap</Button>
        )}
      </div>

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className="text-left"
          >
            <Card
              className={`h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md ${
                statusFilter === 'ALL' ? 'border-brand-500 ring-2 ring-brand-500/20' : ''
              }`}
            >
              <CardContent className="p-4">
                <p className="text-xs font-medium text-slate-500">Total Scrapped</p>
                <p className="mt-1 text-xl font-bold text-slate-900">
                  {Number(summary.totalScrapQuantity)}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500">Total scrapped quantity (click to view all)</p>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === 'COSTING' ? 'ALL' : 'COSTING'))}
            className="text-left"
          >
            <Card
              className={`h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md ${
                statusFilter === 'COSTING' ? 'border-amber-500 ring-2 ring-amber-500/20' : ''
              }`}
            >
              <CardContent className="p-4">
                <p className="text-xs font-medium text-slate-500">Scrap Costing</p>
                <p className="mt-1 text-xl font-bold text-amber-700">{formatINR(summary.totalEstimatedValue)}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">Click to filter records with costing</p>
              </CardContent>
            </Card>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === 'SOLD' ? 'ALL' : 'SOLD'))}
            className="text-left"
          >
            <Card
              className={`h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-md ${
                statusFilter === 'SOLD' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : ''
              }`}
            >
              <CardContent className="p-4">
                <p className="text-xs font-medium text-slate-500">Scrap Sold Value</p>
                <p className="mt-1 text-xl font-bold text-emerald-700">{formatINR(summary.totalRealizedRecoveryValue)}</p>
                <p className="mt-0.5 text-[11px] text-slate-500">Click to view sold scrap proof</p>
              </CardContent>
            </Card>
          </button>
        </div>
      )}

      {feedback && <div className="rounded-lg bg-indigo-50 px-4 py-3 text-sm text-indigo-800">{feedback}</div>}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle>Scrap Registry ({visibleRecords.length})</CardTitle>
            {statusFilter !== 'ALL' && (
              <Badge variant={statusFilter === 'SOLD' ? 'success' : 'warning'}>
                Filter: {statusFilter === 'SOLD' ? 'Sold Scrap' : 'With Costing'}
              </Badge>
            )}
          </div>
          {statusFilter !== 'ALL' && (
            <Button size="sm" variant="outline" onClick={() => setStatusFilter('ALL')}>
              Show All
            </Button>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-5 py-3">Scrap ID</th>
                  <th className="px-5 py-3">Material & Qty</th>
                  <th className="px-5 py-3">Category / Job Card</th>
                  <th className="px-5 py-3 text-right">Costing</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Workflow</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRecords.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      {statusFilter === 'SOLD'
                        ? 'No scrap has been sold yet.'
                        : 'No scrap records found.'}
                    </td>
                  </tr>
                ) : (
                  visibleRecords.map((s) => (
                    <tr key={s.id}>
                      <td className="px-5 py-3.5">
                        <p className="font-mono font-semibold text-slate-900">{s.scrapCode}</p>
                        <p className="text-xs text-slate-500">{new Date(s.recordedAt).toLocaleDateString('en-IN')}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <p className="font-medium text-slate-900">{s.item.name}</p>
                        <p>Total: {Number(s.quantity)} • Rem: {Number(s.remainingQuantity)} {s.item.uom.code}</p>
                      </td>
                      <td className="px-5 py-3.5 text-xs">
                        <Badge>{s.category}</Badge>
                        <p className="mt-1 text-slate-500">{s.jobCard?.jobCardNumber || 'No Job Card'}</p>
                      </td>
                      <td className="px-5 py-3.5 text-right text-xs">
                        <p>Costing: {formatINR(s.estimatedValue)}</p>
                        <p className="font-semibold text-emerald-700">Sold Value: {formatINR(s.realizedValue)}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={s.status === 'STORED' || s.status === 'SOLD' ? 'success' : s.status === 'REJECTED' ? 'danger' : 'warning'}>
                          {s.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex justify-end gap-1.5">
                          {s.status === 'RECORDED' && can(PERMISSIONS.SCRAP_VERIFY) && (
                            <Button size="sm" onClick={() => verifyScrap(s, true)}>
                              <Check className="h-3.5 w-3.5" /> Verify
                            </Button>
                          )}
                          {['VERIFIED', 'STORED'].includes(s.status) && Number(s.remainingQuantity) > 0 && can(PERMISSIONS.SCRAP_DISPOSE) && (
                            <Button size="sm" variant="secondary" onClick={() => disposeScrap(s)}>
                              <Recycle className="h-3.5 w-3.5" /> Dispose/Sell
                            </Button>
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

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-lg">
            <CardHeader><CardTitle>Record Scrap / Waste</CardTitle></CardHeader>
            <CardContent>
              <form onSubmit={recordScrap} className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Material *</label>
                  <select value={form.itemId} onChange={(e) => setForm({ ...form, itemId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                    {items.map((i) => <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>)}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input label="Quantity" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Category *</label>
                    <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as any })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      {Object.values(ScrapCategory).map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Related Job Card (Optional)</label>
                    <select value={form.jobCardId} onChange={(e) => setForm({ ...form, jobCardId: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                      <option value="">None</option>
                      {jobCards.map((j) => <option key={j.id} value={j.id}>{j.jobCardNumber}</option>)}
                    </select>
                  </div>
                  <Input label="Costing (INR)" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} />
                </div>
                <Input label="Reason" required value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit">Generate Scrap ID & Submit</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
