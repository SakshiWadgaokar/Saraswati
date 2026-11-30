'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EmployeeCategory,
  EmployeeStatus,
  FACTORY_STAFF_DESIGNATIONS,
  OFFICE_STAFF_DESIGNATIONS,
  PERMISSIONS,
} from '@erp/shared';
import { Briefcase, Factory, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { InfoTip } from '@/components/ui/info-tip';

const EMPTY_FORM = {
  fullName: '',
  employeeCode: '',
  employeeCategory: EmployeeCategory.OFFICE_STAFF as EmployeeCategory,
  designation: '',
  department: '',
  mobile: '',
  email: '',
  joiningDate: new Date().toISOString().slice(0, 10),
  assignedLocationId: '',
  hourlyLaborRate: '',
  status: EmployeeStatus.ACTIVE as EmployeeStatus,
};

export default function EmployeesAdminPage() {
  const { can } = useAuth();
  const canManage = can(PERMISSIONS.EMPLOYEES_MANAGE);

  const [categoryTab, setCategoryTab] = useState<'ALL' | EmployeeCategory>('ALL');
  const [employees, setEmployees] = useState<any[]>([]);
  const [counts, setCounts] = useState({ all: 0, officeStaff: 0, factoryStaff: 0 });
  const [locations, setLocations] = useState<any[]>([]);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [designationFilter, setDesignationFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<any | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: '100',
        ...(categoryTab !== 'ALL' ? { employeeCategory: categoryTab } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(departmentFilter ? { department: departmentFilter } : {}),
        ...(designationFilter ? { designation: designationFilter } : {}),
        ...(search ? { search } : {}),
      });
      const [eRes, locRes] = await Promise.all([
        apiRequest<{ data: any[]; counts?: { all: number; officeStaff: number; factoryStaff: number } }>(`/employees?${qs}`),
        apiRequest<any[]>('/inventory/locations').catch(() => []),
      ]);
      setEmployees(eRes.data || []);
      if (eRes.counts) setCounts(eRes.counts);
      setLocations(locRes || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load employees.');
    } finally {
      setLoading(false);
    }
  }, [categoryTab, statusFilter, departmentFilter, designationFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const departments = useMemo(
    () => Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort(),
    [employees],
  );
  const designations = useMemo(
    () => Array.from(new Set(employees.map((e) => e.designation).filter(Boolean))).sort(),
    [employees],
  );

  const openCreate = () => {
    const defaultCat = categoryTab === 'ALL' ? EmployeeCategory.OFFICE_STAFF : categoryTab;
    setEditingEmp(null);
    setError(null);
    setForm({
      ...EMPTY_FORM,
      employeeCategory: defaultCat,
      department: defaultCat === EmployeeCategory.OFFICE_STAFF ? 'Administration' : 'Production',
    });
    setShowModal(true);
  };

  const openEdit = (emp: any) => {
    setEditingEmp(emp);
    setError(null);
    setForm({
      fullName: emp.fullName || '',
      employeeCode: emp.employeeCode || '',
      employeeCategory: emp.employeeCategory || EmployeeCategory.FACTORY_STAFF,
      designation: emp.designation || '',
      department: emp.department || '',
      mobile: emp.mobile || '',
      email: emp.email && !String(emp.email).endsWith('@staff.local') ? emp.email : '',
      joiningDate: emp.joiningDate ? new Date(emp.joiningDate).toISOString().slice(0, 10) : '',
      assignedLocationId: emp.assignedLocationId || '',
      hourlyLaborRate: emp.hourlyLaborRate ? String(Number(emp.hourlyLaborRate)) : '',
      status: emp.status || EmployeeStatus.ACTIVE,
    });
    setShowModal(true);
  };

  const saveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    setSaving(true);
    try {
      const payload: any = {
        fullName: form.fullName.trim(),
        employeeCategory: form.employeeCategory,
        designation: form.designation.trim() || 'Staff',
        department: form.department.trim() || (form.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'Administration' : 'Production'),
        mobile: form.mobile.trim(),
        email: form.email.trim() || '',
        joiningDate: form.joiningDate || undefined,
        assignedLocationId: form.assignedLocationId || null,
        hourlyLaborRate: form.hourlyLaborRate ? Number(form.hourlyLaborRate).toFixed(2) : null,
        status: form.status,
      };
      if (form.employeeCode.trim()) {
        payload.employeeCode = form.employeeCode.trim().toUpperCase();
      }

      if (editingEmp) {
        await apiRequest(`/employees/${editingEmp.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        setFeedback(`Employee "${form.fullName}" updated.`);
      } else {
        await apiRequest('/employees', {
          method: 'POST',
          body: JSON.stringify({ ...payload, createPortalLogin: false }),
        });
        setFeedback(`Employee "${form.fullName}" added to ${form.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'Office Staff' : 'Factory Staff'}.`);
      }
      setShowModal(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save employee.');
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
      const res = await apiRequest<{ message: string }>(`/employees/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setFeedback(res.message);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete/deactivate employee.');
    } finally {
      setSaving(false);
    }
  };

  const designationPresets =
    form.employeeCategory === EmployeeCategory.OFFICE_STAFF
      ? OFFICE_STAFF_DESIGNATIONS
      : FACTORY_STAFF_DESIGNATIONS;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Employee Management</h2>
          <InfoTip text="Manage Office Staff and Factory Staff separately with department, designation, and status filters. Deactivating preserves all historical records." />
        </div>
        {canManage && (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {feedback && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{feedback}</div>}

      {/* Separate Staff Category Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <Button
          size="sm"
          variant={categoryTab === 'ALL' ? 'primary' : 'outline'}
          onClick={() => setCategoryTab('ALL')}
        >
          <Users className="h-3.5 w-3.5" /> All Staff ({counts.all})
        </Button>
        <Button
          size="sm"
          variant={categoryTab === EmployeeCategory.OFFICE_STAFF ? 'primary' : 'outline'}
          onClick={() => setCategoryTab(EmployeeCategory.OFFICE_STAFF)}
        >
          <Briefcase className="h-3.5 w-3.5" /> Office Staff ({counts.officeStaff})
        </Button>
        <Button
          size="sm"
          variant={categoryTab === EmployeeCategory.FACTORY_STAFF ? 'primary' : 'outline'}
          onClick={() => setCategoryTab(EmployeeCategory.FACTORY_STAFF)}
        >
          <Factory className="h-3.5 w-3.5" /> Factory Staff ({counts.factoryStaff})
        </Button>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <CardTitle>
            {categoryTab === EmployeeCategory.OFFICE_STAFF
              ? 'Office Staff'
              : categoryTab === EmployeeCategory.FACTORY_STAFF
                ? 'Factory Staff'
                : 'All Employees'}{' '}
            ({employees.length})
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Designations</option>
              {designations.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All Statuses</option>
              {Object.values(EmployeeStatus).map((st) => (
                <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
              ))}
            </select>
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, ID, role..."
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
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Designation / Dept</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3 text-right">Job Cards</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={canManage ? 7 : 6} className="p-8 text-center text-slate-500">Loading employees...</td></tr>
                ) : employees.length === 0 ? (
                  <tr><td colSpan={canManage ? 7 : 6} className="p-8 text-center text-slate-500">No employees match your filter.</td></tr>
                ) : (
                  employees.map((e) => (
                    <tr key={e.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{e.fullName}</p>
                        <p className="font-mono text-xs text-slate-500">{e.employeeCode}</p>
                      </td>
                      <td className="px-4 py-3.5">
                        <Badge variant={e.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'info' : 'default'}>
                          {e.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'Office Staff' : 'Factory Staff'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        <p className="font-medium text-slate-900">{e.designation}</p>
                        <p className="text-slate-500">{e.department}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p>{e.mobile || '-'}</p>
                        <p className="text-slate-400">{e.email && !String(e.email).endsWith('@staff.local') ? e.email : ''}</p>
                      </td>
                      <td className="px-4 py-3.5 text-right font-medium">{e._count?.jobCardAssignments ?? 0}</td>
                      <td className="px-4 py-3.5">
                        <Badge
                          variant={
                            e.status === 'ACTIVE'
                              ? 'success'
                              : e.status === 'ON_LEAVE'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {String(e.status).replace(/_/g, ' ')}
                        </Badge>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex justify-end gap-1.5">
                            <Button size="sm" variant="outline" onClick={() => openEdit(e)}>
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button size="sm" variant="danger" onClick={() => setDeleteTarget(e)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Add / Edit Employee Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4">
          <Card className="w-full max-w-xl max-h-[92vh] overflow-y-auto">
            <CardHeader>
              <CardTitle>{editingEmp ? `Edit Employee — ${editingEmp.employeeCode}` : 'Add Employee'}</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={saveEmployee} className="grid gap-3 sm:grid-cols-2">
                {/* Employee Category */}
                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700">Employee Category *</label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          employeeCategory: EmployeeCategory.OFFICE_STAFF,
                          department: prev.department === 'Production' ? 'Administration' : prev.department,
                        }))
                      }
                      className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                        form.employeeCategory === EmployeeCategory.OFFICE_STAFF
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Briefcase className="h-4 w-4" /> Office Staff
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          employeeCategory: EmployeeCategory.FACTORY_STAFF,
                          department: prev.department === 'Administration' ? 'Production' : prev.department,
                        }))
                      }
                      className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                        form.employeeCategory === EmployeeCategory.FACTORY_STAFF
                          ? 'border-brand-600 bg-brand-50 text-brand-700'
                          : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Factory className="h-4 w-4" /> Factory Staff
                    </button>
                  </div>
                </div>

                <Input
                  label="Full Name"
                  required
                  placeholder="Enter employee name"
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
                <Input
                  label="Employee ID"
                  placeholder="Leave blank to auto-generate"
                  value={form.employeeCode}
                  onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                />

                <div>
                  <Input
                    label="Designation"
                    required
                    placeholder={form.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'e.g. Accountant, HR, Manager' : 'e.g. Machine Operator, Supervisor'}
                    value={form.designation}
                    onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  />
                  <div className="mt-1 flex flex-wrap gap-1">
                    {designationPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setForm((prev) => ({ ...prev, designation: preset }))}
                        className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] text-slate-600 hover:bg-indigo-50 hover:text-brand-700"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Input
                  label="Department"
                  required
                  placeholder={form.employeeCategory === EmployeeCategory.OFFICE_STAFF ? 'e.g. Accounts, HR, Sales' : 'e.g. Production, Quality, Warehouse'}
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />

                <Input
                  label="Phone / Mobile"
                  placeholder="e.g. 9876543210"
                  value={form.mobile}
                  onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                />
                <Input
                  label="Email (Optional)"
                  type="email"
                  placeholder="employee@company.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />

                <Input
                  label="Joining Date"
                  type="date"
                  value={form.joiningDate}
                  onChange={(e) => setForm({ ...form, joiningDate: e.target.value })}
                />
                <div>
                  <label className="block text-sm font-medium text-slate-700">Employment Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    {Object.values(EmployeeStatus).map((st) => (
                      <option key={st} value={st}>{st.replace(/_/g, ' ')}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700">Assigned Location (Optional)</label>
                  <select
                    value={form.assignedLocationId}
                    onChange={(e) => setForm({ ...form, assignedLocationId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">None</option>
                    {locations.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ))}
                  </select>
                </div>
                <Input
                  label="Hourly Labor Rate (Optional, ₹)"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.hourlyLaborRate}
                  onChange={(e) => setForm({ ...form, hourlyLaborRate: e.target.value })}
                />

                <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
                  <Button type="button" variant="outline" onClick={() => setShowModal(false)}>Cancel</Button>
                  <Button type="submit" loading={saving}>{editingEmp ? 'Save Changes' : 'Add Employee'}</Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Delete / Deactivate Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <Card className="w-full max-w-md">
            <CardHeader><CardTitle>Delete / Deactivate Employee</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-slate-600">
                Are you sure you want to remove <strong>{deleteTarget.fullName}</strong> ({deleteTarget.employeeCode})?
                If this employee has any historical job cards, production, or activity records, they will be safely deactivated (not permanently erased) to preserve historical records.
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
