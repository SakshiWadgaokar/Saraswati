'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { PERMISSIONS, ScrapCategory, formatINR } from '@erp/shared';
import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  Plus,
  Trash2,
  Unlock,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

export default function JobCardsPage() {
  const { can } = useAuth();
  const [cards, setCards] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [employees, setEmployees] = useState<any[]>([]);
  const [locations, setLocations] = useState<any[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Create Job Card modal state
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    finishedProductId: '',
    targetQuantity: '10',
    locationId: '',
    selectedEmployeeIds: [] as string[],
    customWorkerInput: '',
    customWorkerNames: [] as string[],
    materials: [{ itemId: '', requiredQuantity: '10' }],
    notes: '',
  });

  // Daily End-of-Day Update / Next-Day Worker Handoff modal state
  const [dailyTarget, setDailyTarget] = useState<any | null>(null);
  const [dailyForm, setDailyForm] = useState({
    workDate: new Date().toISOString().slice(0, 10),
    selectedEmployeeIds: [] as string[],
    customWorkerInput: '',
    customWorkerNames: [] as string[],
    completedToday: false,
    notes: '',
  });

  // Complete & Close Job Card modal state (Raw Materials + Scrap Check)
  const [closeTarget, setCloseTarget] = useState<any | null>(null);
  const [closeForm, setCloseForm] = useState({
    goodQuantity: '',
    destLocationId: '',
    materialsUsed: [{ itemId: '', quantityUsed: '' }],
    hasScrap: false,
    scrapItemId: '',
    scrapQuantity: '',
    scrapCategory: ScrapCategory.PRODUCTION_WASTE,
    scrapCosting: '0.00',
    scrapReason: '',
    notes: '',
  });

  // Workflow Timeline modal state
  const [workflowCard, setWorkflowCard] = useState<any | null>(null);

  const load = useCallback(async () => {
    const [jcRes, itemRes, empRes, locRes] = await Promise.all([
      apiRequest<{ data: any[] }>('/job-cards?limit=50').catch(() => ({ data: [] })),
      apiRequest<{ data: any[] }>('/inventory/items?limit=100').catch(() => ({ data: [] })),
      apiRequest<{ data: any[] }>('/employees?limit=100').catch(() => ({ data: [] })),
      apiRequest<any[]>('/inventory/locations').catch(() => []),
    ]);
    setCards(jcRes.data);
    setItems(itemRes.data);
    setEmployees(empRes.data);
    setLocations(locRes);

    const fg = itemRes.data.find((i) => i.itemType === 'FINISHED_GOOD') || itemRes.data[0];
    const rm = itemRes.data.find((i) => i.itemType === 'RAW_MATERIAL') || itemRes.data[0];
    const fac = locRes.find((l) => l.locationType === 'FACTORY') || locRes[0];
    setCreateForm((f) => ({
      ...f,
      finishedProductId: f.finishedProductId || fg?.id || '',
      locationId: f.locationId || fac?.id || '',
      materials:
        f.materials.length === 1 && !f.materials[0].itemId
          ? [{ itemId: rm?.id || '', requiredQuantity: '10' }]
          : f.materials,
    }));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rawMaterialItems = items.filter((i) => i.itemType === 'RAW_MATERIAL');
  const finishedGoodItems = items.filter((i) => i.itemType === 'FINISHED_GOOD');
  const productOptions = finishedGoodItems.length > 0 ? finishedGoodItems : items;
  const materialOptions = rawMaterialItems.length > 0 ? rawMaterialItems : items;

  const toggleCreateEmployee = (empId: string) => {
    setCreateForm((f) => ({
      ...f,
      selectedEmployeeIds: f.selectedEmployeeIds.includes(empId)
        ? f.selectedEmployeeIds.filter((id) => id !== empId)
        : [...f.selectedEmployeeIds, empId],
    }));
  };

  const addCreateCustomWorkers = () => {
    const parts = createForm.customWorkerInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    if (parts.length === 0) return;
    setCreateForm((f) => ({
      ...f,
      customWorkerNames: Array.from(new Set([...f.customWorkerNames, ...parts])),
      customWorkerInput: '',
    }));
  };

  const createJobCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);

    const pendingTyped = createForm.customWorkerInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    const allWorkerNames = Array.from(new Set([...createForm.customWorkerNames, ...pendingTyped]));

    if (createForm.selectedEmployeeIds.length === 0 && allWorkerNames.length === 0) {
      setError('Assign at least one worker (select from list or type worker name).');
      return;
    }

    const validMaterials = createForm.materials.filter((m) => m.itemId && Number(m.requiredQuantity) > 0);
    if (validMaterials.length === 0) {
      setError('Specify at least one required raw material.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<any>('/job-cards', {
        method: 'POST',
        body: JSON.stringify({
          finishedProductId: createForm.finishedProductId,
          targetQuantity: createForm.targetQuantity,
          locationId: createForm.locationId,
          employeeIds: createForm.selectedEmployeeIds,
          workerNames: allWorkerNames,
          materials: validMaterials,
          notes: createForm.notes || null,
        }),
      });
      setShowCreate(false);
      setCreateForm((f) => ({
        ...f,
        selectedEmployeeIds: [],
        customWorkerInput: '',
        customWorkerNames: [],
        notes: '',
      }));
      setFeedback(`Job Card ${res.jobCardNumber} created and assigned to ${res.assignments?.length || 1} worker(s).`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create Job Card.');
    } finally {
      setSaving(false);
    }
  };

  const openDailyModal = (jc: any) => {
    setError(null);
    setFeedback(null);
    setDailyTarget(jc);
    setDailyForm({
      workDate: new Date().toISOString().slice(0, 10),
      selectedEmployeeIds: (jc.assignments || []).map((a: any) => a.employee.id),
      customWorkerInput: '',
      customWorkerNames: [],
      completedToday: false,
      notes: '',
    });
  };

  const openCloseModal = (jc: any) => {
    setError(null);
    setFeedback(null);
    setCloseTarget(jc);
    const mainWh = locations.find((l) => l.locationType === 'MAIN_WAREHOUSE') || locations[0];
    const planned = (jc.plannedMaterials || []).map((m: any) => ({
      itemId: m.item.id,
      quantityUsed: String(Number(m.requiredQuantity)),
    }));
    setCloseForm({
      goodQuantity: String(Number(jc.targetQuantity)),
      destLocationId: mainWh?.id || jc.location?.id || '',
      materialsUsed:
        planned.length > 0
          ? planned
          : [{ itemId: materialOptions[0]?.id || '', quantityUsed: '1' }],
      hasScrap: false,
      scrapItemId: jc.finishedProduct?.id || planned[0]?.itemId || materialOptions[0]?.id || '',
      scrapQuantity: '',
      scrapCategory: ScrapCategory.PRODUCTION_WASTE,
      scrapCosting: '0.00',
      scrapReason: '',
      notes: '',
    });
  };

  const submitDailyUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dailyTarget) return;
    setError(null);

    if (dailyForm.completedToday) {
      const target = dailyTarget;
      setDailyTarget(null);
      openCloseModal(target);
      return;
    }

    const pendingTyped = dailyForm.customWorkerInput
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2);
    const allWorkerNames = Array.from(new Set([...dailyForm.customWorkerNames, ...pendingTyped]));

    setSaving(true);
    try {
      await apiRequest(`/job-cards/${dailyTarget.id}/daily-update`, {
        method: 'POST',
        body: JSON.stringify({
          workDate: dailyForm.workDate,
          employeeIds: dailyForm.selectedEmployeeIds,
          workerNames: allWorkerNames,
          completedToday: false,
          notes: dailyForm.notes,
        }),
      });
      setDailyTarget(null);
      setFeedback(`Daily progress saved for ${dailyTarget.jobCardNumber}. Job Card remains ongoing for next shift/day.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save daily update.');
    } finally {
      setSaving(false);
    }
  };

  const submitCompleteAndClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closeTarget) return;
    setError(null);

    const validMaterials = closeForm.materialsUsed.filter(
      (m) => m.itemId && Number(m.quantityUsed) > 0,
    );
    if (validMaterials.length === 0) {
      setError('Specify at least one raw material used.');
      return;
    }
    if (closeForm.hasScrap && (!closeForm.scrapQuantity || Number(closeForm.scrapQuantity) <= 0)) {
      setError('Enter the scrap quantity since scrap was marked as Yes.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<any>(`/job-cards/${closeTarget.id}/complete-and-close`, {
        method: 'POST',
        body: JSON.stringify({
          goodQuantity: closeForm.goodQuantity,
          destLocationId: closeForm.destLocationId,
          materialsUsed: validMaterials,
          hasScrap: closeForm.hasScrap,
          scrapItemId: closeForm.hasScrap ? closeForm.scrapItemId || null : null,
          scrapQuantity: closeForm.hasScrap ? closeForm.scrapQuantity : null,
          scrapCategory: closeForm.hasScrap ? closeForm.scrapCategory : null,
          scrapCosting: closeForm.hasScrap ? Number(closeForm.scrapCosting || 0).toFixed(2) : null,
          scrapReason: closeForm.hasScrap ? closeForm.scrapReason || 'Scrap recorded on job completion' : null,
          notes: closeForm.notes || null,
        }),
      });
      const scrapNote = res.scrapRecord ? ` Scrap logged (${res.scrapRecord.scrapCode}).` : '';
      const receiptNote = res.receiptNumber ? ` Finished goods received (${res.receiptNumber}).` : '';
      setCloseTarget(null);
      setFeedback(`Job Card ${closeTarget.jobCardNumber} completed & closed.${receiptNote}${scrapNote} Stock updated.`);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to complete and close Job Card.');
    } finally {
      setSaving(false);
    }
  };

  const reopenCard = async (jc: any) => {
    const reason = window.prompt(`Enter audit reason to reopen ${jc.jobCardNumber}:`);
    if (!reason) return;
    await apiRequest(`/job-cards/${jc.id}/reopen`, { method: 'POST', body: JSON.stringify({ reason }) });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Job Cards, Production & Costing</h2>
          <InfoTip text="Create job cards with multiple workers, log daily end-of-day progress or next-day handoffs, and capture raw materials used plus scrap details when closing." />
        </div>
        {can(PERMISSIONS.JOB_CARDS_CREATE) && (
          <Button onClick={() => setShowCreate(true)}>
            <Plus className="h-4 w-4" /> Create Job Card
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
      )}
      {feedback && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm text-indigo-800">{feedback}</div>
      )}

      <Card>
        <CardHeader><CardTitle>Job Cards ({cards.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Job Card / Product</th>
                  <th className="px-4 py-3">Assigned Workers</th>
                  <th className="px-4 py-3">Output / Target</th>
                  <th className="px-4 py-3 text-right">Costing / Unit</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cards.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      No job cards created yet. Click &quot;Create Job Card&quot; to assign work.
                    </td>
                  </tr>
                ) : (
                  cards.map((jc) => (
                    <tr key={jc.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <p className="font-mono font-semibold text-slate-900">{jc.jobCardNumber}</p>
                        <p className="text-xs text-slate-600">{jc.finishedProduct.name}</p>
                        <p className="text-[11px] text-slate-400">
                          {jc.dailyLogs?.length || 0} daily log{(jc.dailyLogs?.length || 0) === 1 ? '' : 's'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {(jc.assignments || []).map((a: any) => (
                            <Badge key={a.id || a.employee.id} variant="default">
                              {a.employee.fullName}
                            </Badge>
                          ))}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-semibold text-slate-900">
                          {Number(jc.finishedQuantity)} / {Number(jc.targetQuantity)} {jc.finishedProduct.uom.code}
                        </p>
                        <p className="text-slate-500">Scrap: {Number(jc.scrapQuantity)}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right text-xs">
                        <p className="font-semibold">{jc.costPerUnit ? formatINR(jc.costPerUnit) : 'Pending'}</p>
                        <p className={jc.costingComplete ? 'text-emerald-600' : 'text-amber-600'}>
                          {jc.costingComplete ? 'Complete' : 'Partial Costing'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={
                            jc.status === 'CLOSED'
                              ? 'success'
                              : jc.status === 'IN_PROGRESS'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {jc.status === 'IN_PROGRESS' ? 'ONGOING' : jc.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button size="sm" variant="outline" onClick={() => setWorkflowCard(jc)}>
                            <ClipboardList className="h-3.5 w-3.5" /> Workflow
                          </Button>
                          {can(PERMISSIONS.JOB_CARDS_EXECUTE) && jc.status !== 'CLOSED' && (
                            <Button size="sm" variant="outline" onClick={() => openDailyModal(jc)}>
                              <CalendarCheck className="h-3.5 w-3.5" /> Daily Update
                            </Button>
                          )}
                          {can(PERMISSIONS.JOB_CARDS_CLOSE) && jc.status !== 'CLOSED' && (
                            <Button size="sm" onClick={() => openCloseModal(jc)}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Complete & Close
                            </Button>
                          )}
                          {can(PERMISSIONS.JOB_CARDS_REOPEN) && jc.status === 'CLOSED' && (
                            <Button size="sm" variant="outline" onClick={() => reopenCard(jc)}>
                              <Unlock className="h-3.5 w-3.5" /> Reopen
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

      {/* 1. CREATE JOB CARD MODAL (MULTI-WORKER + MULTIPLE RAW MATERIALS) */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="my-8 w-full max-w-2xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Create Manufacturing Job Card</CardTitle>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={createJobCard} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Finished Product *</label>
                    <select
                      required
                      value={createForm.finishedProductId}
                      onChange={(e) => setCreateForm({ ...createForm, finishedProductId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {productOptions.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.sku} — {i.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Input
                    label="Target Production Qty"
                    required
                    value={createForm.targetQuantity}
                    onChange={(e) => setCreateForm({ ...createForm, targetQuantity: e.target.value })}
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">Factory / Production Location *</label>
                  <select
                    required
                    value={createForm.locationId}
                    onChange={(e) => setCreateForm({ ...createForm, locationId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>

                {/* Multi-Worker Selection & Custom Name Entry */}
                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
                    <Users className="h-4 w-4 text-brand-600" />
                    Assign Workers (Select multiple or enter worker names) *
                  </div>
                  {employees.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {employees.map((emp) => {
                        const checked = createForm.selectedEmployeeIds.includes(emp.id);
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => toggleCreateEmployee(emp.id)}
                            className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                              checked
                                ? 'border-brand-600 bg-brand-600 text-white'
                                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            {emp.fullName} ({emp.employeeCode})
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <input
                      value={createForm.customWorkerInput}
                      onChange={(e) => setCreateForm({ ...createForm, customWorkerInput: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCreateCustomWorkers();
                        }
                      }}
                      placeholder="Type worker name(s), e.g. Ramesh Patil, Suresh Kumar"
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                    <Button type="button" size="sm" variant="outline" onClick={addCreateCustomWorkers}>
                      Add Worker
                    </Button>
                  </div>
                  {createForm.customWorkerNames.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {createForm.customWorkerNames.map((name) => (
                        <span
                          key={name}
                          className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-medium text-indigo-800"
                        >
                          {name}
                          <button
                            type="button"
                            onClick={() =>
                              setCreateForm((f) => ({
                                ...f,
                                customWorkerNames: f.customWorkerNames.filter((n) => n !== name),
                              }))
                            }
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Planned Raw Materials (Multiple) */}
                <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-800">Planned Raw Materials *</label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setCreateForm((f) => ({
                          ...f,
                          materials: [
                            ...f.materials,
                            { itemId: materialOptions[0]?.id || '', requiredQuantity: '1' },
                          ],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Material
                    </Button>
                  </div>
                  {createForm.materials.map((mat, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-end gap-2">
                      <div className="col-span-7">
                        <select
                          value={mat.itemId}
                          onChange={(e) => {
                            const next = [...createForm.materials];
                            next[idx] = { ...next[idx], itemId: e.target.value };
                            setCreateForm({ ...createForm, materials: next });
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                        >
                          {materialOptions.map((i) => (
                            <option key={i.id} value={i.id}>{i.sku} — {i.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-4">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          placeholder="Qty"
                          value={mat.requiredQuantity}
                          onChange={(e) => {
                            const next = [...createForm.materials];
                            next[idx] = { ...next[idx], requiredQuantity: e.target.value };
                            setCreateForm({ ...createForm, materials: next });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        {createForm.materials.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCreateForm((f) => ({
                                ...f,
                                materials: f.materials.filter((_, i) => i !== idx),
                              }))
                            }
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <Input
                  label="Work Instructions / Notes"
                  value={createForm.notes}
                  onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })}
                />

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
                  <Button type="submit" loading={saving}>Create Job Card</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 2. DAILY END-OF-DAY UPDATE / NEXT-DAY HANDOFF MODAL */}
      {dailyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="my-8 w-full max-w-xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Daily Progress & Worker Handoff — {dailyTarget.jobCardNumber}</CardTitle>
              <button
                type="button"
                onClick={() => setDailyTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitDailyUpdate} className="space-y-4">
                <Input
                  label="Work Date"
                  type="date"
                  required
                  value={dailyForm.workDate}
                  onChange={(e) => setDailyForm({ ...dailyForm, workDate: e.target.value })}
                />

                <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-sm font-semibold text-slate-800">
                    Workers Working on This Day (Select or add next-day handoff worker)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {employees.map((emp) => {
                      const checked = dailyForm.selectedEmployeeIds.includes(emp.id);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() =>
                            setDailyForm((f) => ({
                              ...f,
                              selectedEmployeeIds: checked
                                ? f.selectedEmployeeIds.filter((id) => id !== emp.id)
                                : [...f.selectedEmployeeIds, emp.id],
                            }))
                          }
                          className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                            checked
                              ? 'border-brand-600 bg-brand-600 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {emp.fullName}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <input
                      value={dailyForm.customWorkerInput}
                      onChange={(e) => setDailyForm({ ...dailyForm, customWorkerInput: e.target.value })}
                      placeholder="Add another worker name for handoff..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const parts = dailyForm.customWorkerInput
                          .split(',')
                          .map((s) => s.trim())
                          .filter((s) => s.length >= 2);
                        if (!parts.length) return;
                        setDailyForm((f) => ({
                          ...f,
                          customWorkerNames: Array.from(new Set([...f.customWorkerNames, ...parts])),
                          customWorkerInput: '',
                        }));
                      }}
                    >
                      Add
                    </Button>
                  </div>
                  {dailyForm.customWorkerNames.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {dailyForm.customWorkerNames.map((n) => (
                        <Badge key={n} variant="info">{n}</Badge>
                      ))}
                    </div>
                  )}
                </div>

                {/* End-of-day completion choice */}
                <div className="space-y-2">
                  <label className="block text-sm font-semibold text-slate-800">
                    End-of-Day Status *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDailyForm({ ...dailyForm, completedToday: false })}
                      className={`rounded-lg border px-3 py-2.5 text-left text-xs font-semibold ${
                        !dailyForm.completedToday
                          ? 'border-amber-500 bg-amber-50 text-amber-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      Not Completed — Ongoing
                      <span className="mt-0.5 block font-normal text-slate-500">
                        Keep job card open for next day / shift
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDailyForm({ ...dailyForm, completedToday: true })}
                      className={`rounded-lg border px-3 py-2.5 text-left text-xs font-semibold ${
                        dailyForm.completedToday
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      Completed — Close Job Card
                      <span className="mt-0.5 block font-normal text-slate-500">
                        Proceed to raw materials & scrap closure
                      </span>
                    </button>
                  </div>
                </div>

                {!dailyForm.completedToday && (
                  <div>
                    <label className="block text-sm font-medium text-slate-700">
                      End-of-Day Progress / Handoff Notes *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={dailyForm.notes}
                      onChange={(e) => setDailyForm({ ...dailyForm, notes: e.target.value })}
                      placeholder="Describe work done today and pending work for tomorrow..."
                      className="mt-1 w-full rounded-lg border border-slate-300 p-2.5 text-sm"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setDailyTarget(null)}>Cancel</Button>
                  <Button type="submit" loading={saving}>
                    {dailyForm.completedToday ? 'Proceed to Close Job Card' : 'Save Daily Progress'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 3. COMPLETE & CLOSE JOB CARD MODAL (RAW MATERIALS USED + SCRAP CHECK) */}
      {closeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="my-8 w-full max-w-2xl">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Complete & Close Job Card — {closeTarget.jobCardNumber}</CardTitle>
              <button
                type="button"
                onClick={() => setCloseTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitCompleteAndClose} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label={`Finished Output Qty (${closeTarget.finishedProduct?.uom?.code || 'Units'})`}
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={closeForm.goodQuantity}
                    onChange={(e) => setCloseForm({ ...closeForm, goodQuantity: e.target.value })}
                  />
                  <div>
                    <label className="block text-sm font-medium text-slate-700">Store Finished Goods Into *</label>
                    <select
                      required
                      value={closeForm.destLocationId}
                      onChange={(e) => setCloseForm({ ...closeForm, destLocationId: e.target.value })}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      {locations.map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  Target: <span className="font-semibold text-slate-900">{Number(closeTarget.targetQuantity)}</span>
                  {' • '}Good Output: <span className="font-semibold text-emerald-700">{Number(closeForm.goodQuantity || 0)}</span>
                  {closeForm.hasScrap && (
                    <>
                      {' • '}Scrapped: <span className="font-semibold text-amber-700">{Number(closeForm.scrapQuantity || 0)}</span>
                    </>
                  )}
                  <span className="block pt-0.5 text-[11px] text-slate-500">
                    Raw materials used below are automatically deducted from warehouse stock; good output is added to stock.
                  </span>
                </div>

                {/* Raw Materials Required / Used */}
                <div className="space-y-2 rounded-xl border border-slate-200 p-3.5">
                  <div className="flex items-center justify-between">
                    <label className="text-sm font-semibold text-slate-800">
                      Raw Materials Required / Used *
                    </label>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setCloseForm((f) => ({
                          ...f,
                          materialsUsed: [
                            ...f.materialsUsed,
                            { itemId: materialOptions[0]?.id || '', quantityUsed: '1' },
                          ],
                        }))
                      }
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Material
                    </Button>
                  </div>
                  {closeForm.materialsUsed.map((m, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-end gap-2">
                      <div className="col-span-7">
                        <select
                          value={m.itemId}
                          onChange={(e) => {
                            const next = [...closeForm.materialsUsed];
                            next[idx] = { ...next[idx], itemId: e.target.value };
                            setCloseForm({ ...closeForm, materialsUsed: next });
                          }}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                        >
                          {materialOptions.map((it) => (
                            <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>
                          ))}
                        </select>
                      </div>
                      <div className="col-span-4">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          required
                          placeholder="Qty used"
                          value={m.quantityUsed}
                          onChange={(e) => {
                            const next = [...closeForm.materialsUsed];
                            next[idx] = { ...next[idx], quantityUsed: e.target.value };
                            setCloseForm({ ...closeForm, materialsUsed: next });
                          }}
                          className="w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm"
                        />
                      </div>
                      <div className="col-span-1 text-right">
                        {closeForm.materialsUsed.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCloseForm((f) => ({
                                ...f,
                                materialsUsed: f.materialsUsed.filter((_, i) => i !== idx),
                              }))
                            }
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Scrap Check */}
                <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-3.5">
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                    <label className="text-sm font-semibold text-slate-900">
                      Did anything go into Scrap? *
                    </label>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCloseForm((f) => ({
                            ...f,
                            hasScrap: false,
                            scrapQuantity: '',
                            goodQuantity: String(Number(closeTarget.targetQuantity)),
                          }))
                        }
                        className={`rounded-md px-3.5 py-1 text-xs font-semibold ${
                          !closeForm.hasScrap ? 'bg-slate-900 text-white' : 'text-slate-600'
                        }`}
                      >
                        No Scrap
                      </button>
                      <button
                        type="button"
                        onClick={() => setCloseForm((f) => ({ ...f, hasScrap: true }))}
                        className={`rounded-md px-3.5 py-1 text-xs font-semibold ${
                          closeForm.hasScrap ? 'bg-amber-600 text-white' : 'text-slate-600'
                        }`}
                      >
                        Yes, Log Scrap
                      </button>
                    </div>
                  </div>

                  {closeForm.hasScrap && (
                    <div className="grid gap-3 pt-1 sm:grid-cols-2">
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Scrapped Material / Item *</label>
                        <select
                          required
                          value={closeForm.scrapItemId}
                          onChange={(e) => setCloseForm({ ...closeForm, scrapItemId: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                        >
                          {items.map((it) => (
                            <option key={it.id} value={it.id}>{it.sku} — {it.name}</option>
                          ))}
                        </select>
                      </div>
                      <Input
                        label="Scrap Quantity"
                        type="number"
                        min="0.01"
                        step="any"
                        required
                        value={closeForm.scrapQuantity}
                        onChange={(e) => {
                          const nextScrap = e.target.value;
                          const targetQty = Number(closeTarget.targetQuantity || 0);
                          const scrapNum = Number(nextScrap || 0);
                          const autoGood =
                            Number.isFinite(scrapNum) && scrapNum >= 0
                              ? String(Math.max(0, Number((targetQty - scrapNum).toFixed(4))))
                              : closeForm.goodQuantity;
                          setCloseForm({
                            ...closeForm,
                            scrapQuantity: nextScrap,
                            goodQuantity: autoGood,
                          });
                        }}
                      />
                      <div>
                        <label className="block text-xs font-medium text-slate-700">Scrap Category *</label>
                        <select
                          value={closeForm.scrapCategory}
                          onChange={(e) => setCloseForm({ ...closeForm, scrapCategory: e.target.value as any })}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm"
                        >
                          {Object.values(ScrapCategory).map((c) => (
                            <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                          ))}
                        </select>
                      </div>
                      <Input
                        label="Scrap Costing (INR)"
                        type="number"
                        step="0.01"
                        min="0"
                        value={closeForm.scrapCosting}
                        onChange={(e) => setCloseForm({ ...closeForm, scrapCosting: e.target.value })}
                      />
                      <div className="sm:col-span-2">
                        <Input
                          label="What scrap was made / Reason *"
                          required
                          placeholder="e.g. Offcut metal waste / damaged unit during cutting"
                          value={closeForm.scrapReason}
                          onChange={(e) => setCloseForm({ ...closeForm, scrapReason: e.target.value })}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <Input
                  label="Closure Notes (Optional)"
                  value={closeForm.notes}
                  onChange={(e) => setCloseForm({ ...closeForm, notes: e.target.value })}
                />

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setCloseTarget(null)}>Cancel</Button>
                  <Button type="submit" loading={saving}>Complete & Close Job Card</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* 4. WORKFLOW TIMELINE MODAL */}
      {workflowCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          onClick={() => setWorkflowCard(null)}
        >
          <Card className="max-h-[85vh] w-full max-w-2xl overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Workflow Timeline — {workflowCard.jobCardNumber}</CardTitle>
                <p className="mt-0.5 text-xs text-slate-500">
                  {workflowCard.finishedProduct?.name} • Target: {Number(workflowCard.targetQuantity)} {workflowCard.finishedProduct?.uom?.code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkflowCard(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Assigned Workers</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(workflowCard.assignments || []).map((a: any) => (
                    <Badge key={a.id || a.employee.id} variant="info">
                      {a.employee.fullName} ({a.employee.employeeCode})
                    </Badge>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Raw Materials</p>
                <div className="mt-1.5 space-y-1 text-xs">
                  {(workflowCard.plannedMaterials || []).map((m: any) => (
                    <div key={m.id} className="flex justify-between rounded bg-slate-50 px-3 py-1.5">
                      <span className="font-medium text-slate-800">{m.item.name}</span>
                      <span className="text-slate-600">
                        Required: {Number(m.requiredQuantity)} • Used: {Number(m.consumedQuantity)} {m.item.uom.code}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Daily Workflow Logs</p>
                {!workflowCard.dailyLogs?.length ? (
                  <p className="mt-1.5 text-xs text-slate-500">No daily updates recorded yet.</p>
                ) : (
                  <div className="mt-2 space-y-2">
                    {workflowCard.dailyLogs.map((log: any) => (
                      <div key={log.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {log.workDate || new Date(log.recordedAt).toLocaleDateString('en-IN')}
                          </span>
                          <Badge variant={log.completedToday ? 'success' : 'warning'}>
                            {log.completedToday ? 'Completed & Closed' : 'Ongoing'}
                          </Badge>
                        </div>
                        {Array.isArray(log.workerNames) && log.workerNames.length > 0 && (
                          <p className="mt-1 text-slate-600">
                            <span className="font-medium">Workers:</span> {log.workerNames.join(', ')}
                          </p>
                        )}
                        {log.notes && <p className="mt-1 text-slate-700">{log.notes}</p>}
                        {log.hasScrap && (
                          <p className="mt-1 font-medium text-amber-700">
                            Scrap Logged: {log.scrapCode} ({log.scrapQuantity})
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
