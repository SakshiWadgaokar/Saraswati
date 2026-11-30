'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PERMISSIONS, ROLES, formatINR } from '@erp/shared';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Factory,
  IndianRupee,
  Package,
  Recycle,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import { apiRequest } from '@/lib/api-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { InfoTip } from '@/components/ui/info-tip';

function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
  icon: Icon,
  href,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  icon?: any;
  href?: string;
}) {
  const accent = {
    default: 'text-slate-600 bg-slate-100',
    success: 'text-emerald-700 bg-emerald-50',
    warning: 'text-amber-700 bg-amber-50',
    danger: 'text-red-700 bg-red-50',
    info: 'text-indigo-700 bg-indigo-50',
  }[tone];

  const cardInner = (
    <Card className={href ? 'h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md' : 'h-full'}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-medium text-slate-500">{label}</p>
          {Icon && (
            <div className={`rounded-lg p-1.5 ${accent}`}>
              <Icon className="h-4 w-4" />
            </div>
          )}
        </div>
        <p className="mt-2 text-xl font-bold tracking-tight text-slate-900">{value}</p>
        <div className="mt-1 flex items-center justify-between gap-1">
          {sub ? <p className="text-[11px] text-slate-500">{sub}</p> : <span />}
          {href && <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
        </div>
      </CardContent>
    </Card>
  );

  return href ? <Link href={href} className="block h-full">{cardInner}</Link> : cardInner;
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const primaryRole = user?.roles[0];

  const [range, setRange] = useState('this_month');
  const [adminData, setAdminData] = useState<any>(null);
  const [dealerSummary, setDealerSummary] = useState<any>(null);
  const [activeOffers, setActiveOffers] = useState<any[]>([]);
  const [financeSummary, setFinanceSummary] = useState<any>(null);
  const [accountantExtras, setAccountantExtras] = useState<{
    payments: any[];
    invoices: any[];
    dealers: any[];
    expenses: any[];
  }>({ payments: [], invoices: [], dealers: [], expenses: [] });
  const [accountantAnalytics, setAccountantAnalytics] = useState<any>(null);
  const [inventoryAnalytics, setInventoryAnalytics] = useState<any>(null);
  const [lowStock, setLowStock] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async (forceFresh = false) => {
    if (!user) return;
    setLoading(true);
    const reqOpts = forceFresh ? { skipCache: true } : {};
    try {
      if (can(PERMISSIONS.DASHBOARD_ADMIN)) {
        const res = await apiRequest(`/analytics/dashboard?range=${range}`, reqOpts);
        setAdminData(res);
      } else if (primaryRole === ROLES.DEALER) {
        const [res, offersRes] = await Promise.all([
          apiRequest('/dealers/me/summary', reqOpts),
          apiRequest<any[]>('/offers/active', reqOpts).catch(() => []),
        ]);
        setDealerSummary(res);
        setActiveOffers(offersRes);
      } else if (primaryRole === ROLES.ACCOUNTANT) {
        const [sumRes, finAnalyticsRes, payRes, invRes, dlrRes, expRes] = await Promise.all([
          apiRequest('/finance/summary', reqOpts),
          apiRequest(`/analytics/finance-dashboard?range=${range}`, reqOpts).catch(() => null),
          apiRequest<{ data: any[] }>('/finance/payments?limit=6', reqOpts).catch(() => ({ data: [] })),
          apiRequest<{ data: any[] }>('/finance/invoices?limit=8', reqOpts).catch(() => ({ data: [] })),
          apiRequest<{ data: any[] }>('/dealers?limit=50', reqOpts).catch(() => ({ data: [] })),
          apiRequest<{ data: any[] }>('/finance/expenses?limit=6', reqOpts).catch(() => ({ data: [] })),
        ]);
        setFinanceSummary(sumRes);
        setAccountantAnalytics(finAnalyticsRes);
        setAccountantExtras({
          payments: payRes.data || [],
          invoices: invRes.data || [],
          dealers: dlrRes.data || [],
          expenses: expRes.data || [],
        });
      } else if (primaryRole === ROLES.INVENTORY_MANAGER) {
        const [res, invAnalyticsRes] = await Promise.all([
          apiRequest('/inventory/dashboard-summary', reqOpts),
          apiRequest(`/analytics/inventory-dashboard?range=${range}`, reqOpts).catch(() => null),
        ]);
        setLowStock(res);
        setInventoryAnalytics(invAnalyticsRes);
      }
    } catch {
      // Errors handled gracefully via empty state
    } finally {
      setLoading(false);
    }
  }, [user, can, primaryRole, range]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (!user) return null;

  // 1. DEALER PORTAL DASHBOARD
  if (primaryRole === ROLES.DEALER) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">
              {user.dealer?.businessName || user.fullName}
            </h2>
            {user.dealer?.dealerCode && (
              <Badge variant="info">{user.dealer.dealerCode}</Badge>
            )}
            <InfoTip text="Live Order & Account Summary — click any KPI card to inspect supporting purchases, payments, and ledger records." />
          </div>
          <Link href="/dealer/place-order">
            <Button>
              <ShoppingCart className="h-4 w-4" />
              Place New Order
            </Button>
          </Link>
        </div>

        {/* Active Festive / Promotional Offers announced by Owner */}
        {activeOffers.length > 0 && (
          <div className="space-y-3">
            {activeOffers.map((offer) => (
              <div
                key={offer.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/90 p-4 shadow-sm sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="warning">{offer.occasion} Special</Badge>
                    <Badge variant="success">{Number(offer.discountPercent)}% OFF</Badge>
                    <span className="font-mono text-xs font-bold text-slate-700">Code: {offer.code}</span>
                  </div>
                  <p className="mt-1.5 text-base font-bold text-slate-900">{offer.title}</p>
                  <p className="text-xs text-slate-700">
                    {offer.description || `Avail ${Number(offer.discountPercent)}% discount on your wholesale order.`}
                    {' '}Valid until {new Date(offer.validTo).toLocaleDateString('en-IN')}.
                  </p>
                </div>
                <Link href={`/dealer/place-order?offerId=${offer.id}`} className="shrink-0">
                  <Button size="sm">
                    Avail {Number(offer.discountPercent)}% Offer
                  </Button>
                </Link>
              </div>
            ))}
          </div>
        )}

        {loading && !dealerSummary ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading your account summary...</div>
        ) : dealerSummary ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard
              label="Total Purchases (Billed)"
              value={formatINR(dealerSummary.totalBilled)}
              sub={`${dealerSummary.invoiceCount ?? 0} invoice(s)`}
              icon={ClipboardList}
              tone="info"
              href="/dealer/purchases"
            />
            <KpiCard
              label="Total Payments Made"
              value={formatINR(dealerSummary.totalPaid)}
              sub={`${dealerSummary.paymentCompletionPct}% Paid`}
              icon={CreditCard}
              tone="success"
              href="/dealer/payments"
            />
            <KpiCard
              label="Outstanding Balance"
              value={formatINR(dealerSummary.outstandingBalance)}
              sub="View verified ledger"
              icon={Wallet}
              tone={Number(dealerSummary.outstandingBalance) > 0 ? 'warning' : 'success'}
              href="/dealer/ledger"
            />
            <KpiCard
              label="Available Credit"
              value={formatINR(dealerSummary.availableCredit)}
              sub={`Credit Limit: ${formatINR(dealerSummary.creditLimit)}`}
              icon={IndianRupee}
              tone="default"
              href="/dealer/ledger"
            />
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Link href="/dealer/orders">
            <Card className="transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="font-semibold text-slate-900">My Orders</p>
                  <p className="text-xs text-slate-500">{dealerSummary?.openOrdersCount ?? 0} open order(s)</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </CardContent>
            </Card>
          </Link>
          <Link href="/dealer/invoices">
            <Card className="transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="font-semibold text-slate-900">Invoices & PDFs</p>
                  <p className="text-xs text-slate-500">{dealerSummary?.invoiceCount ?? 0} invoice(s)</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </CardContent>
            </Card>
          </Link>
          <Link href="/dealer/ledger">
            <Card className="transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="font-semibold text-slate-900">Account Statement</p>
                  <p className="text-xs text-slate-500">Full debit/credit ledger</p>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400" />
              </CardContent>
            </Card>
          </Link>
        </div>
      </div>
    );
  }

  // 2. ACCOUNTANT DASHBOARD
  if (primaryRole === ROLES.ACCOUNTANT) {
    const salesVal = Number(financeSummary?.totalSalesRevenue?.value || 0);
    const cashVal = Number(financeSummary?.cashReceived?.value || 0);
    const receivablesVal = Number(financeSummary?.pendingReceivables?.value || 0);
    const expensesVal = Number(financeSummary?.operatingExpenses?.value || 0);
    const collectionPct = salesVal > 0 ? Math.min(100, Math.round((cashVal / salesVal) * 100)) : 0;
    const netCashFlow = cashVal - expensesVal;

    const overviewChartData = [
      { metric: 'Sales Billed', amount: salesVal },
      { metric: 'Cash Collected', amount: cashVal },
      { metric: 'Receivables', amount: receivablesVal },
      { metric: 'Expenses', amount: expensesVal },
    ];

    const topDealerReceivables = [...accountantExtras.dealers]
      .sort((a, b) => Number(b.outstandingBalance || 0) - Number(a.outstandingBalance || 0))
      .slice(0, 6)
      .map((d) => ({
        name: d.businessName?.length > 16 ? `${d.businessName.slice(0, 16)}…` : d.businessName,
        outstanding: Number(d.outstandingBalance || 0),
        creditLimit: Number(d.creditLimit || 0),
      }));

    const pendingInvoices = accountantExtras.invoices.filter(
      (inv) => Number(inv.outstandingAmount || 0) > 0 && inv.status !== 'VOID',
    );

    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">Finance &amp; Accounting Dashboard</h2>
            <InfoTip text="Live sales revenue, cash collections, receivables, operating expenses, dealer credit exposure, and recent transactions. Click any KPI card to view supporting records." />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="today">Today</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="prev_month">Previous Month</option>
              <option value="6m">Last 6 Months</option>
            </select>
            <Link href="/finance/payments">
              <Button size="sm">Record Payment</Button>
            </Link>
            <Link href="/finance/expenses">
              <Button size="sm" variant="outline">Record Expense</Button>
            </Link>
            <Button size="sm" variant="outline" onClick={() => void loadDashboard(true)} loading={loading}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
          </div>
        </div>

        {loading && !financeSummary ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading financial summary...</div>
        ) : financeSummary ? (
          <>
            {/* Row 1: Primary Financial KPIs */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label="Total Sales (Billed)" value={formatINR(salesVal)} sub="Actual invoiced revenue" icon={TrendingUp} tone="info" href="/finance/invoices" />
              <KpiCard label="Cash Actually Collected" value={formatINR(cashVal)} sub="Verified payments received" icon={IndianRupee} tone="success" href="/finance/payments" />
              <KpiCard label="Pending Receivables" value={formatINR(receivablesVal)} sub={`${financeSummary.overdueReceivables.overdueInvoiceCount} overdue invoice(s)`} icon={Wallet} tone="warning" href="/dealers" />
              <KpiCard label="Operating Expenses" value={formatINR(expensesVal)} sub={`${financeSummary.operatingExpenses.recordedExpenseCount} entries`} icon={CreditCard} tone="danger" href="/finance/expenses" />
            </div>

            {/* Row 2: Financial Health Strip */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card>
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-slate-500">Collection Efficiency</p>
                    <Badge variant={collectionPct >= 70 ? 'success' : 'warning'}>{collectionPct}%</Badge>
                  </div>
                  <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${collectionPct}%` }}
                    />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {formatINR(cashVal)} collected out of {formatINR(salesVal)} billed
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-slate-500">Net Cash Position (Collections − Expenses)</p>
                  <p className={`mt-2 text-2xl font-bold ${netCashFlow >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                    {formatINR(netCashFlow)}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {accountantExtras.dealers.length} active dealer account(s) tracked
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-4">
                  <p className="text-xs font-medium text-slate-500">Quick Accounting Shortcuts</p>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    <Link href="/finance/invoices" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-center text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Sales Register
                    </Link>
                    <Link href="/finance/ledger" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-center text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Dealer Ledgers
                    </Link>
                    <Link href="/reports" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-center text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Financial Reports
                    </Link>
                    <Link href="/admin/audit-logs" className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-center text-xs font-medium text-slate-700 hover:bg-slate-50">
                      Audit Trail
                    </Link>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Row 3: Charts */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Financial Summary Overview</CardTitle>
                  <CardDescription>Billed sales, cash collected, receivables, and operating expenses (INR)</CardDescription>
                </CardHeader>
                <CardContent className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overviewChartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="metric" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip formatter={(v: any) => formatINR(v)} />
                      <Bar dataKey="amount" name="Amount (₹)" fill="#1b2a4a" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Dealer Receivables vs. Credit Limit</CardTitle>
                    <CardDescription>Top dealer accounts by current outstanding balance</CardDescription>
                  </div>
                  <Link href="/dealers" className="text-xs font-semibold text-brand-600 hover:underline">
                    View all →
                  </Link>
                </CardHeader>
                <CardContent className="h-64">
                  {topDealerReceivables.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={topDealerReceivables}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => formatINR(v)} />
                        <Legend />
                        <Bar dataKey="outstanding" name="Outstanding (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="creditLimit" name="Credit Limit (₹)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No dealer balances recorded yet.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Row 4: Live Recent Activity Tables */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Recent Payments &amp; Receipts</CardTitle>
                    <CardDescription>Latest verified payments credited by dealers</CardDescription>
                  </div>
                  <Link href="/finance/payments" className="text-xs font-semibold text-brand-600 hover:underline">
                    All payments →
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5">Receipt</th>
                          <th className="px-4 py-2.5">Dealer</th>
                          <th className="px-4 py-2.5">Mode</th>
                          <th className="px-4 py-2.5 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {accountantExtras.payments.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              No payments recorded yet.
                            </td>
                          </tr>
                        ) : (
                          accountantExtras.payments.map((p: any) => (
                            <tr key={p.id} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                                {p.receiptNumber}
                              </td>
                              <td className="px-4 py-2.5 text-slate-700">{p.dealer?.businessName || '-'}</td>
                              <td className="px-4 py-2.5 text-slate-500">{p.paymentMode}</td>
                              <td className="px-4 py-2.5 text-right font-semibold text-emerald-700">
                                {formatINR(p.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Pending &amp; Partially Paid Invoices</CardTitle>
                    <CardDescription>Invoices with remaining balance due</CardDescription>
                  </div>
                  <Link href="/finance/invoices" className="text-xs font-semibold text-brand-600 hover:underline">
                    All invoices →
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5">Invoice No</th>
                          <th className="px-4 py-2.5">Dealer</th>
                          <th className="px-4 py-2.5 text-right">Balance Due</th>
                          <th className="px-4 py-2.5 text-right">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pendingInvoices.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              All invoices are fully settled.
                            </td>
                          </tr>
                        ) : (
                          pendingInvoices.slice(0, 6).map((inv: any) => (
                            <tr key={inv.id} className="hover:bg-slate-50">
                              <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">
                                {inv.invoiceNumber}
                              </td>
                              <td className="px-4 py-2.5 text-slate-700">{inv.dealer?.businessName || '-'}</td>
                              <td className="px-4 py-2.5 text-right font-semibold text-amber-700">
                                {formatINR(inv.outstandingAmount)}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <Badge variant={inv.status === 'OVERDUE' ? 'danger' : 'warning'}>
                                  {inv.status === 'PARTIALLY_PAID' ? 'PARTIAL' : inv.status}
                                </Badge>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Row 5: Monthly Revenue vs Purchases & Invoice Status / Payment Collection Trends */}
            {accountantAnalytics && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Monthly Revenue, Purchases &amp; Collections</CardTitle>
                    <CardDescription>6-month financial comparison from live invoices, POs &amp; verified payments</CardDescription>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={accountantAnalytics.monthlyRevenueAndPurchases || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => formatINR(v)} />
                        <Legend />
                        <Bar dataKey="revenue" name="Sales Revenue (₹)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="purchases" name="Purchases (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="collections" name="Collections (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Invoices Status &amp; Outstanding Credit</CardTitle>
                    <CardDescription>
                      Paid ({accountantAnalytics.summary?.paidInvoicesCount || 0}) vs Pending ({accountantAnalytics.summary?.pendingInvoicesCount || 0}) • Credit: {formatINR(accountantAnalytics.summary?.outstandingCredit || 0)}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={accountantAnalytics.invoiceStatusBreakdown || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any, name: any) => (String(name).includes('₹') ? formatINR(v) : v)} />
                        <Legend />
                        <Bar dataKey="amount" name="Amount (₹)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        ) : (
          <div className="py-12 text-center text-sm text-slate-500">Unable to load financial summary. Click Refresh to retry.</div>
        )}
      </div>
    );
  }

  // 3. INVENTORY MANAGER DASHBOARD
  if (primaryRole === ROLES.INVENTORY_MANAGER) {
    const PIE_COLORS = ['#10b981', '#f59e0b', '#ef4444', '#6366f1', '#0ea5e9'];
    return (
      <div className="space-y-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2">
            <h2 className="text-2xl font-bold text-slate-900">Inventory &amp; Warehouse Control</h2>
            <InfoTip text="Multi-location stock accuracy, low stock, zero stock, scrap, production output, stock movement, and monthly consumption." />
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700"
            >
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="this_month">This Month</option>
              <option value="prev_month">Previous Month</option>
              <option value="6m">Last 6 Months</option>
            </select>
            <Button variant="outline" onClick={() => void loadDashboard(true)} loading={loading}>
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link href="/inventory">
              <Button><Boxes className="h-4 w-4" /> Open Stock Overview</Button>
            </Link>
          </div>
        </div>
        {loading && !lowStock ? (
          <div className="py-12 text-center text-sm text-slate-500">Loading inventory summary...</div>
        ) : lowStock ? (
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <KpiCard
                label="Total Stock Qty"
                value={String(Number(inventoryAnalytics?.summary?.totalStockQuantity ?? 0))}
                sub={`${inventoryAnalytics?.summary?.totalActiveItems ?? 0} active items`}
                icon={Boxes}
                tone="info"
                href="/inventory"
              />
              <KpiCard
                label="Raw Material Stock"
                value={String(Number(inventoryAnalytics?.summary?.rawMaterialStock ?? 0))}
                sub="Raw materials on hand"
                icon={Boxes}
                href="/items/raw-materials"
              />
              <KpiCard
                label="Finished Goods"
                value={String(Number(lowStock.finishedGoodsStock ?? 0))}
                sub={`${lowStock.finishedGoodsSkuCount ?? 0} product SKU(s)`}
                icon={Package}
                tone="success"
                href="/items/finished-goods"
              />
              <KpiCard
                label="Low Stock Alerts"
                value={String(lowStock.lowStockAlertsCount ?? 0)}
                sub="At or below minimum"
                icon={AlertTriangle}
                tone={(lowStock.lowStockAlertsCount ?? 0) > 0 ? 'warning' : 'success'}
                href="/inventory"
              />
              <KpiCard
                label="Zero Stock"
                value={String(lowStock.zeroStockCount ?? 0)}
                sub="Items with 0 available"
                icon={Boxes}
                tone={(lowStock.zeroStockCount ?? 0) > 0 ? 'danger' : 'success'}
                href="/inventory"
              />
              <KpiCard
                label="Product Output"
                value={String(Number(lowStock.totalProductionOutput ?? 0))}
                sub={`${lowStock.jobCardsCount ?? 0} job card(s) • Scrap: ${Number(lowStock.totalScrapQuantity ?? 0)}`}
                icon={Factory}
                tone="info"
                href="/manufacturing/job-cards"
              />
            </div>

            {inventoryAnalytics && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Stock Movement (Inward vs. Outward)</CardTitle>
                    <CardDescription>Daily stock receipts vs. consumption/dispatches ({inventoryAnalytics.dateRange?.label})</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    {inventoryAnalytics.stockMovement?.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={inventoryAnalytics.stockMovement}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend />
                          <Area type="monotone" dataKey="inward" name="Inward Qty" stroke="#10b981" fill="#10b981" fillOpacity={0.18} />
                          <Area type="monotone" dataKey="outward" name="Outward Qty" stroke="#ef4444" fill="#ef4444" fillOpacity={0.18} />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-slate-400">
                        No stock movements recorded in this period.
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Monthly Stock Consumption</CardTitle>
                    <CardDescription>Last 6 months production consumption &amp; sales dispatches</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={inventoryAnalytics.monthlyConsumption || []}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="consumed" name="Material Consumed" fill="#6366f1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="dispatched" name="Finished Dispatched" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Raw Material vs. Finished Goods Stock</CardTitle>
                    <CardDescription>On-hand quantity distribution by item category</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    {inventoryAnalytics.stockByType?.length ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={inventoryAnalytics.stockByType}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                          <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                          <YAxis tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Bar dataKey="quantity" name="On-Hand Qty" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-slate-400">
                        No inventory balances recorded yet.
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Stock Health (Healthy vs. Low vs. Zero Stock)</CardTitle>
                    <CardDescription>Breakdown across all active items</CardDescription>
                  </CardHeader>
                  <CardContent className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={inventoryAnalytics.stockHealth || []}
                          dataKey="count"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={88}
                          paddingAngle={3}
                          label
                        >
                          {(inventoryAnalytics.stockHealth || []).map((_: any, i: number) => (
                            <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        ) : null}
      </div>
    );
  }

  // 4. SUPER ADMIN / ADMIN EXECUTIVE DASHBOARD (CLICKABLE KPIs + INVENTORY & ACCOUNTANT GRAPHS)
  const k = adminData?.kpis;
  const c = adminData?.charts;
  const invA = adminData?.inventoryAnalytics;
  const accA = adminData?.accountantAnalytics;
  const STATUS_COLORS = ['#10b981', '#f59e0b', '#6366f1', '#ef4444'];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
        <div className="flex items-center gap-2">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            Executive ERP Dashboard
          </h2>
          <InfoTip text="Real-time database-backed sales, collections, inventory, manufacturing, and accounting analytics. Click any KPI card to inspect supporting records." />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 focus:border-brand-500 focus:outline-none"
          >
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="this_month">This Month</option>
            <option value="prev_month">Previous Month</option>
            <option value="6m">Last 6 Months</option>
          </select>
          <Button variant="outline" onClick={() => void loadDashboard(true)} loading={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      </div>

      {loading && !k ? (
        <div className="py-16 text-center text-sm text-slate-500">Loading live ERP KPIs...</div>
      ) : k ? (
        <>
          {/* Clickable KPI Cards — Balanced 20-card grid (4x5 on xl, 5x4 on lg, zero empty slots) */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
            <KpiCard label="Total Sales Today" value={formatINR(k.totalSalesToday)} sub="Billed revenue (view bills)" icon={TrendingUp} tone="info" href="/finance/invoices" />
            <KpiCard label="Total Sales This Month" value={formatINR(k.totalSalesThisMonth)} sub="Invoiced sales revenue" icon={TrendingUp} tone="info" href="/finance/invoices" />
            <KpiCard label="Total Purchases" value={formatINR(accA?.summary?.totalPurchases ?? 0)} sub={`In ${adminData.dateRange.label}`} icon={ShoppingCart} tone="default" href="/purchases" />
            <KpiCard label="Cash Received Today" value={formatINR(k.cashReceivedToday)} sub="Cash/UPI/bank received" icon={IndianRupee} tone="success" href="/finance/payments" />
            <KpiCard label="Outstanding Credit" value={formatINR(k.outstandingDealerPayments)} sub={`${accA?.summary?.pendingInvoicesCount ?? 0} pending invoice(s)`} icon={Wallet} tone="warning" href="/dealers" />

            <KpiCard label="Total Stock Quantity" value={String(invA?.summary?.totalStockQuantity ?? 0)} sub={`${invA?.summary?.totalActiveItems ?? 0} active items`} icon={Boxes} tone="info" href="/inventory" />
            <KpiCard label="Raw Material Stock" value={k.totalRawMaterialStock} sub="View raw materials" icon={Boxes} href="/items/raw-materials" />
            <KpiCard label="Finished Product Stock" value={k.totalFinishedProductStock} sub="View products" icon={Package} tone="success" href="/items" />
            <KpiCard label="Low Stock Alerts" value={String(k.lowStockAlertsCount)} sub="At or below min level" icon={AlertTriangle} tone={k.lowStockAlertsCount > 0 ? 'warning' : 'success'} href="/inventory" />
            <KpiCard label="Zero Stock Products" value={String(invA?.summary?.zeroStockCount ?? 0)} sub="Out-of-stock items" icon={AlertTriangle} tone={(invA?.summary?.zeroStockCount ?? 0) > 0 ? 'danger' : 'success'} href="/inventory" />

            <KpiCard label="Active Dealers" value={String(k.totalActiveDealers)} sub={`${k.totalDealerTransactions} txn(s) in period`} icon={Users} tone="info" href="/dealers" />
            <KpiCard label="Employees Active Today" value={String(k.employeesActiveToday)} sub="View staff directory" icon={Users} href="/employees" />
            <KpiCard label="Job Cards Today" value={`${k.jobCardsCreatedToday} / ${k.jobCardsCompletedToday}`} sub="Created / Completed" icon={Wrench} href="/manufacturing/job-cards" />
            <KpiCard label="Total Production Today" value={k.totalProductionToday} sub="Good finished units" icon={Factory} tone="info" href="/manufacturing/job-cards" />
            <KpiCard label="Scrap Generated Today" value={k.totalScrapGeneratedToday} sub="View scrap registry" icon={Recycle} tone="danger" href="/scrap" />

            <KpiCard label="Paid Invoices" value={String(accA?.summary?.paidInvoicesCount ?? 0)} sub={formatINR(accA?.summary?.paidInvoicesAmount ?? 0)} icon={CheckCircle2} tone="success" href="/finance/invoices" />
            <KpiCard label="Manufacturing Cost Today" value={formatINR(k.totalManufacturingCostToday)} sub="View production costing" icon={Factory} href="/manufacturing/job-cards" />
            <KpiCard label="Business Expenses" value={formatINR(k.businessExpenses)} sub={`In ${adminData.dateRange.label}`} icon={CreditCard} tone="warning" href="/finance/expenses" />
            <KpiCard
              label="Estimated Gross Profit"
              value={formatINR(k.estimatedGrossProfit.value)}
              sub={k.estimatedGrossProfit.status === 'ESTIMATED' ? 'Sales ex-tax minus COGS' : 'Incomplete cost data'}
              tone={k.estimatedGrossProfit.status === 'ESTIMATED' ? 'success' : 'warning'}
              href="/reports"
            />
            <KpiCard
              label="Estimated Net Profit"
              value={k.estimatedNetProfit.value !== null ? formatINR(k.estimatedNetProfit.value) : 'Incomplete Data'}
              sub={k.estimatedNetProfit.note}
              tone={k.estimatedNetProfit.value !== null ? 'success' : 'warning'}
              href="/reports"
            />
          </div>

          {/* SECTION 1: ACCOUNTANT & FINANCIAL ANALYTICS */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-800">Financial &amp; Accountant Analytics</h3>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Monthly Revenue, Purchases &amp; Collections</CardTitle>
                  <CardDescription>6-month live comparison of invoiced sales, purchase orders, and verified collections</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {accA?.monthlyRevenueAndPurchases?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={accA.monthlyRevenueAndPurchases}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => formatINR(v)} />
                        <Legend />
                        <Bar dataKey="revenue" name="Monthly Revenue (₹)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="purchases" name="Total Purchases (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="collections" name="Collections (₹)" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No monthly financial data yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Payment Collection Trends (Sales vs. Cash)</CardTitle>
                  <CardDescription>Daily billed sales compared against verified payments received ({adminData.dateRange.label})</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {c?.salesAndCollection?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={c.salesAndCollection}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => formatINR(v)} />
                        <Legend />
                        <Area type="monotone" dataKey="salesRevenue" name="Sales Revenue (₹)" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.14} />
                        <Area type="monotone" dataKey="cashCollected" name="Cash Collected (₹)" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No sales or payment transactions in this period yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Invoice Status &amp; Outstanding Credit</CardTitle>
                  <CardDescription>Paid, partially paid, unpaid credit, and overdue invoices</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {accA?.invoiceStatusBreakdown?.some((x: any) => x.count > 0) ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={accA.invoiceStatusBreakdown.filter((x: any) => x.count > 0)}
                          dataKey="count"
                          nameKey="status"
                          cx="50%"
                          cy="50%"
                          innerRadius={52}
                          outerRadius={88}
                          paddingAngle={3}
                          label={({ status, count }: any) => `${status}: ${count}`}
                        >
                          {accA.invoiceStatusBreakdown
                            .filter((x: any) => x.count > 0)
                            .map((_: any, i: number) => (
                              <Cell key={i} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />
                            ))}
                        </Pie>
                        <Tooltip />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No invoice status data recorded yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Dealer Performance &amp; Outstanding Credit</CardTitle>
                  <CardDescription>Top dealers by billed sales vs. current outstanding balance</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {c?.dealerPerformance?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={c.dealerPerformance}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="dealerName" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(v: any) => formatINR(v)} />
                        <Legend />
                        <Bar dataKey="salesAmount" name="Sales (₹)" fill="#6366f1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="outstandingAmount" name="Outstanding (₹)" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No dealer sales data recorded yet.
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>

          {/* SECTION 2: INVENTORY & PRODUCTION ANALYTICS */}
          <div className="space-y-3">
            <h3 className="text-base font-bold text-slate-800">Inventory &amp; Stock Analytics</h3>
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Stock Movement (Inward vs. Outward)</CardTitle>
                  <CardDescription>Daily stock inflow vs. consumption &amp; dispatches ({adminData.dateRange.label})</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {invA?.stockMovement?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={invA.stockMovement}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Area type="monotone" dataKey="inward" name="Inward Qty" stroke="#10b981" fill="#10b981" fillOpacity={0.18} />
                        <Area type="monotone" dataKey="outward" name="Outward Qty" stroke="#ef4444" fill="#ef4444" fillOpacity={0.18} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No stock movement transactions in this period yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Monthly Stock Consumption</CardTitle>
                  <CardDescription>Last 6 months raw material consumption &amp; finished goods dispatches</CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {invA?.monthlyConsumption?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={invA.monthlyConsumption}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="consumed" name="Material Consumed" fill="#6366f1" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="dispatched" name="Dispatched Units" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No monthly consumption recorded yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Raw Material vs. Finished Goods Stock &amp; Health</CardTitle>
                  <CardDescription>
                    Total: {invA?.summary?.totalStockQuantity ?? 0} • Low: {invA?.summary?.lowStockCount ?? 0} • Zero: {invA?.summary?.zeroStockCount ?? 0}
                  </CardDescription>
                </CardHeader>
                <CardContent className="h-72">
                  {invA?.stockByType?.length ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={invA.stockByType}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="quantity" name="On-Hand Qty" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-full items-center justify-center text-sm text-slate-400">
                      No stock balances recorded yet.
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Low Stock &amp; Zero Stock Alerts ({adminData.lowStockAlerts?.length || 0})</CardTitle>
                  <CardDescription>Items at or below configured minimum stock levels</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-2.5">Item</th>
                          <th className="px-4 py-2.5">Location</th>
                          <th className="px-4 py-2.5 text-right">Avail / Min</th>
                          <th className="px-4 py-2.5 text-right">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {!adminData.lowStockAlerts?.length ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              All items are above minimum stock thresholds.
                            </td>
                          </tr>
                        ) : (
                          adminData.lowStockAlerts.map((a: any, idx: number) => (
                            <tr key={idx}>
                              <td className="px-4 py-2.5 font-medium text-slate-900">{a.itemName}</td>
                              <td className="px-4 py-2.5 text-slate-600">{a.locationName}</td>
                              <td className="px-4 py-2.5 text-right">
                                <Badge variant="danger">
                                  {Number(a.availableQuantity).toFixed(1)} / {Number(a.minStockLevel).toFixed(1)} {a.uom}
                                </Badge>
                              </td>
                              <td className="px-4 py-2.5 text-right font-medium">
                                {formatINR(a.estimatedReplenishmentCost)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
