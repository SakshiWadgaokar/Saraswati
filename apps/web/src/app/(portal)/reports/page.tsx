'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROLES } from '@erp/shared';
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react';
import { apiRequest, getAccessToken } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/info-tip';
import { DateRangeCalendar } from '@/components/ui/date-range-calendar';

export default function ReportsHubPage() {
  const { user } = useAuth();
  const isInventoryManager = user?.roles[0] === ROLES.INVENTORY_MANAGER;

  const reportTypes = useMemo(() => {
    if (isInventoryManager) {
      return [
        { id: 'inward-outward', label: 'Inward & Outward' },
        { id: 'inventory', label: 'Current Stock & Valuation' },
        { id: 'manufacturing', label: 'Manufacturing & Costing' },
        { id: 'scrap', label: 'Scrap & Waste Costing' },
      ];
    }
    return [
      { id: 'sales', label: 'Sales & Invoices' },
      { id: 'payments', label: 'Payment Collections' },
      { id: 'inward-outward', label: 'Inward & Outward' },
      { id: 'inventory', label: 'Current Stock & Valuation' },
      { id: 'manufacturing', label: 'Manufacturing & Costing' },
      { id: 'scrap', label: 'Scrap & Waste Costing' },
    ];
  }, [isInventoryManager]);

  const [type, setType] = useState(isInventoryManager ? 'inward-outward' : 'sales');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [report, setReport] = useState<{ title: string; columns: string[]; rows: string[][] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!reportTypes.some((rt) => rt.id === type)) {
      setType(reportTypes[0].id);
    }
  }, [reportTypes, type]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setGenerateOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      });
      const res = await apiRequest<any>(`/reports/${type}?${qs}`);
      setReport(res);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, [type, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportFile = async (format: 'csv' | 'xlsx' | 'pdf') => {
    setGenerateOpen(false);
    setExporting(true);
    try {
      const qs = new URLSearchParams({
        format,
        ...(dateFrom ? { dateFrom } : {}),
        ...(dateTo ? { dateTo } : {}),
      });
      const token = getAccessToken();
      const res = await fetch(`/api/v1/reports/${type}/export?${qs}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-report.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold text-slate-900">Reports & Exports</h2>
          <InfoTip text="Live database-backed reports. Click Generate to export in PDF, Excel (.xlsx), or CSV format." />
        </div>

        {/* Single Generate Dropdown Button */}
        <div className="relative" ref={menuRef}>
          <Button
            size="sm"
            loading={exporting}
            onClick={() => setGenerateOpen((v) => !v)}
          >
            <Download className="h-3.5 w-3.5" />
            Generate
            <ChevronDown className="h-3.5 w-3.5" />
          </Button>
          {generateOpen && (
            <div className="absolute right-0 top-10 z-40 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => void exportFile('pdf')}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <FileText className="h-3.5 w-3.5 text-red-600" />
                Generate PDF (.pdf)
              </button>
              <button
                type="button"
                onClick={() => void exportFile('xlsx')}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                Generate Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={() => void exportFile('csv')}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5 text-indigo-600" />
                Generate CSV (.csv)
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {reportTypes.map((rt) => (
          <Button
            key={rt.id}
            size="sm"
            variant={type === rt.id ? 'primary' : 'outline'}
            onClick={() => setType(rt.id)}
          >
            {rt.label}
          </Button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          <DateRangeCalendar
            dateFrom={dateFrom}
            dateTo={dateTo}
            onChange={(from, to) => {
              setDateFrom(from);
              setDateTo(to);
            }}
          />
        </div>
      </div>

      <Card>
        <CardHeader><CardTitle>{report?.title || 'Report'}</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b bg-slate-50 uppercase text-slate-600">
                <tr>
                  {report?.columns.map((col, idx) => (
                    <th key={idx} className="whitespace-nowrap px-4 py-3">{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={report?.columns.length || 1} className="p-8 text-center text-slate-500">
                      Generating live report...
                    </td>
                  </tr>
                ) : !report?.rows.length ? (
                  <tr>
                    <td colSpan={report?.columns.length || 1} className="p-8 text-center text-slate-500">
                      No matching records for the selected filters.
                    </td>
                  </tr>
                ) : (
                  report.rows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-50">
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="whitespace-nowrap px-4 py-2.5 text-slate-800">{cell}</td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
