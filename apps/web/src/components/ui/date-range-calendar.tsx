'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DateRangeCalendarProps {
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string;   // YYYY-MM-DD or ''
  onChange: (from: string, to: string) => void;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatDDMMYY(iso: string): string {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y.slice(-2)}`;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_HEADERS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function DateRangeCalendar({ dateFrom, dateTo, onChange }: DateRangeCalendarProps) {
  const [open, setOpen] = useState(false);
  const initialDate = dateFrom ? new Date(`${dateFrom}T00:00:00`) : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectingSecond, setSelectingSecond] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setSelectingSecond(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const cells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const list: Array<string | null> = [];
    for (let i = 0; i < firstDay; i++) list.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      list.push(toIsoDate(new Date(viewYear, viewMonth, d)));
    }
    return list;
  }, [viewYear, viewMonth]);

  const handleDayClick = (iso: string) => {
    if (!selectingSecond || !dateFrom) {
      onChange(iso, '');
      setSelectingSecond(true);
    } else {
      if (iso < dateFrom) {
        onChange(iso, dateFrom);
      } else {
        onChange(dateFrom, iso);
      }
      setSelectingSecond(false);
      setOpen(false);
    }
  };

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const label =
    dateFrom && dateTo
      ? `${formatDDMMYY(dateFrom)} – ${formatDDMMYY(dateTo)}`
      : dateFrom
        ? `${formatDDMMYY(dateFrom)} – Pick end date`
        : 'DD/MM/YY (Select Range)';

  return (
    <div ref={containerRef} className="relative">
      <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <Calendar className="h-3.5 w-3.5 text-slate-500" />
          <span>{label}</span>
        </button>
        {(dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => {
              onChange('', '');
              setSelectingSecond(false);
            }}
            aria-label="Clear date range"
            className="border-l border-slate-200 px-2 py-1.5 text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={prevMonth}
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-slate-900">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="rounded-md p-1 text-slate-600 hover:bg-slate-100"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <p className="mb-2 text-center text-[11px] text-slate-500">
            {selectingSecond ? 'Select End Date (To)' : 'Select Start Date (From)'}
          </p>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px]">
            {DAY_HEADERS.map((d) => (
              <div key={d} className="py-1 font-semibold text-slate-400">
                {d}
              </div>
            ))}
            {cells.map((iso, idx) => {
              if (!iso) return <div key={`empty-${idx}`} />;
              const isStart = iso === dateFrom;
              const isEnd = iso === dateTo;
              const inRange = Boolean(dateFrom && dateTo && iso > dateFrom && iso < dateTo);
              const dayNum = Number(iso.slice(-2));
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => handleDayClick(iso)}
                  className={`rounded-md py-1.5 font-medium transition-colors ${
                    isStart || isEnd
                      ? 'bg-[#1b2a4a] text-white'
                      : inRange
                        ? 'bg-indigo-100 text-indigo-900'
                        : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
