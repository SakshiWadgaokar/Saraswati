import { Injectable } from '@nestjs/common';
import Decimal from 'decimal.js';
import { PrismaService } from '../../common/prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { FinanceService } from '../finance/finance.service';

export interface DateWindow {
  from: Date;
  to: Date;
  label: string;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly financeService: FinanceService,
  ) {}

  resolveDateRange(range?: string, dateFrom?: string, dateTo?: string): DateWindow {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    if (range === 'custom' && dateFrom && dateTo) {
      return { from: new Date(dateFrom), to: new Date(dateTo), label: 'Custom Range' };
    }
    if (range === 'yesterday') {
      const yFrom = new Date(startOfToday);
      yFrom.setDate(yFrom.getDate() - 1);
      const yTo = new Date(endOfToday);
      yTo.setDate(yTo.getDate() - 1);
      return { from: yFrom, to: yTo, label: 'Yesterday' };
    }
    if (range === '7d') {
      const from = new Date(startOfToday);
      from.setDate(from.getDate() - 6);
      return { from, to: endOfToday, label: 'Last 7 Days' };
    }
    if (range === '30d') {
      const from = new Date(startOfToday);
      from.setDate(from.getDate() - 29);
      return { from, to: endOfToday, label: 'Last 30 Days' };
    }
    if (range === 'prev_month') {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      const to = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      return { from, to, label: 'Previous Month' };
    }
    if (range === '6m') {
      const from = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);
      return { from, to: endOfToday, label: 'Last 6 Months' };
    }
    if (range === 'today') {
      return { from: startOfToday, to: endOfToday, label: 'Today' };
    }
    // Default: This Month
    const from = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    return { from, to: endOfToday, label: 'This Month' };
  }

  /**
   * Returns all 19 database-backed Admin Dashboard KPIs plus chart datasets.
   */
  async getAdminDashboard(range?: string, dateFrom?: string, dateTo?: string) {
    const win = this.resolveDateRange(range, dateFrom, dateTo);
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

    const [
      salesTodayAgg,
      salesMonthAgg,
      cashTodayAgg,
      dealerOutAgg,
      dealerTxnCount,
      activeDealersCount,
      rawStockRows,
      fgStockRows,
      lowStock,
      activeEmpActivities,
      jcCreatedToday,
      jcCompletedToday,
      prodTodayAgg,
      scrapTodayAgg,
      mfgCostTodayAgg,
      financeSummary,
    ] = await Promise.all([
      this.prisma.salesInvoice.aggregate({
        where: { status: { not: 'VOID' }, invoiceDate: { gte: startOfToday, lte: endOfToday } },
        _sum: { totalAmount: true },
      }),
      this.prisma.salesInvoice.aggregate({
        where: { status: { not: 'VOID' }, invoiceDate: { gte: startOfMonth, lte: endOfToday } },
        _sum: { totalAmount: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          verificationStatus: { not: 'REVERSED' },
          paymentDate: { gte: startOfToday, lte: endOfToday },
        },
        _sum: { amount: true },
      }),
      this.prisma.dealer.aggregate({
        where: { outstandingBalance: { gt: 0 } },
        _sum: { outstandingBalance: true },
      }),
      this.prisma.dealerLedgerEntry.count({
        where: { entryDate: { gte: win.from, lte: win.to } },
      }),
      this.prisma.dealer.count({ where: { status: 'ACTIVE' } }),
      this.prisma.inventoryBalance.findMany({
        where: { item: { itemType: 'RAW_MATERIAL', isActive: true } },
        select: { quantityOnHand: true, averageUnitCost: true },
      }),
      this.prisma.inventoryBalance.findMany({
        where: { item: { itemType: 'FINISHED_GOOD', isActive: true } },
        select: { quantityOnHand: true, averageUnitCost: true },
      }),
      this.inventoryService.getLowStockAlerts(),
      this.prisma.employeeActivity.findMany({
        where: { occurredAt: { gte: startOfToday, lte: endOfToday } },
        distinct: ['employeeId'],
        select: { employeeId: true },
      }),
      this.prisma.jobCard.count({
        where: { createdAt: { gte: startOfToday, lte: endOfToday } },
      }),
      this.prisma.jobCard.count({
        where: { closedAt: { gte: startOfToday, lte: endOfToday } },
      }),
      this.prisma.productionRecord.aggregate({
        where: { recordType: 'OUTPUT', recordedAt: { gte: startOfToday, lte: endOfToday } },
        _sum: { goodQuantity: true },
      }),
      this.prisma.scrapRecord.aggregate({
        where: { status: { not: 'REJECTED' }, recordedAt: { gte: startOfToday, lte: endOfToday } },
        _sum: { quantity: true },
      }),
      this.prisma.productionCost.aggregate({
        where: { recordedAt: { gte: startOfToday, lte: endOfToday } },
        _sum: { amount: true },
      }),
      this.financeService.getFinanceSummary(win.from.toISOString(), win.to.toISOString()),
    ]);

    const totalRawStockQty = rawStockRows.reduce(
      (acc, r) => acc.plus(r.quantityOnHand.toString()),
      new Decimal(0),
    );
    const totalFgStockQty = fgStockRows.reduce(
      (acc, r) => acc.plus(r.quantityOnHand.toString()),
      new Decimal(0),
    );

    const kpis = {
      totalSalesToday: new Decimal(salesTodayAgg._sum.totalAmount?.toString() ?? '0').toFixed(2),
      totalSalesThisMonth: new Decimal(salesMonthAgg._sum.totalAmount?.toString() ?? '0').toFixed(2),
      cashReceivedToday: new Decimal(cashTodayAgg._sum.amount?.toString() ?? '0').toFixed(2),
      outstandingDealerPayments: new Decimal(dealerOutAgg._sum.outstandingBalance?.toString() ?? '0').toFixed(2),
      totalDealerTransactions: dealerTxnCount,
      totalActiveDealers: activeDealersCount,
      totalRawMaterialStock: totalRawStockQty.toFixed(2),
      totalFinishedProductStock: totalFgStockQty.toFixed(2),
      lowStockAlertsCount: lowStock.count,
      estimatedReplenishmentCost: lowStock.totalEstimatedReplenishmentCost,
      employeesActiveToday: activeEmpActivities.length,
      jobCardsCreatedToday: jcCreatedToday,
      jobCardsCompletedToday: jcCompletedToday,
      totalProductionToday: new Decimal(prodTodayAgg._sum.goodQuantity?.toString() ?? '0').toFixed(2),
      totalScrapGeneratedToday: new Decimal(scrapTodayAgg._sum.quantity?.toString() ?? '0').toFixed(2),
      totalManufacturingCostToday: new Decimal(mfgCostTodayAgg._sum.amount?.toString() ?? '0').toFixed(2),
      businessExpenses: financeSummary.operatingExpenses.value,
      estimatedGrossProfit: financeSummary.estimatedGrossProfit,
      estimatedNetProfit: financeSummary.estimatedNetProfit,
    };

    const [charts, inventoryAnalytics, accountantAnalytics] = await Promise.all([
      this.getDashboardCharts(win),
      this.getInventoryAnalytics(range, dateFrom, dateTo),
      this.getAccountantAnalytics(range, dateFrom, dateTo),
    ]);

    return {
      dateRange: { from: win.from.toISOString(), to: win.to.toISOString(), label: win.label },
      kpis,
      financeSummary,
      lowStockAlerts: lowStock.alerts.slice(0, 10),
      charts,
      inventoryAnalytics,
      accountantAnalytics,
    };
  }

  /**
   * Real database-backed Inventory analytics & charts (Total Stock, Low Stock, Zero Stock,
   * Raw Materials vs Finished Goods, Stock Movement, Monthly Consumption).
   */
  async getInventoryAnalytics(range?: string, dateFrom?: string, dateTo?: string) {
    const win = this.resolveDateRange(range, dateFrom, dateTo);
    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);

    const [activeItems, balances, rangeTxns, consumptionTxns, lowStock] = await Promise.all([
      this.prisma.item.findMany({
        where: { isActive: true },
        select: {
          id: true,
          sku: true,
          name: true,
          itemType: true,
          minStockLevel: true,
          uom: { select: { code: true } },
        },
      }),
      this.prisma.inventoryBalance.findMany({
        include: {
          item: { select: { id: true, name: true, sku: true, itemType: true, isActive: true } },
          location: { select: { id: true, name: true } },
        },
      }),
      this.prisma.inventoryTransaction.findMany({
        where: { transactionDate: { gte: win.from, lte: win.to } },
        select: { transactionDate: true, transactionType: true, quantity: true },
        orderBy: { transactionDate: 'asc' },
      }),
      this.prisma.inventoryTransaction.findMany({
        where: {
          transactionDate: { gte: sixMonthsAgo, lte: now },
          transactionType: { in: ['MATERIAL_CONSUMPTION', 'MATERIAL_ISSUE', 'DISPATCH', 'STOCK_ADJUSTMENT_OUT'] },
        },
        select: { transactionDate: true, transactionType: true, quantity: true },
        orderBy: { transactionDate: 'asc' },
      }),
      this.inventoryService.getLowStockAlerts(),
    ]);

    const availByItem = new Map<string, Decimal>();
    const onHandByType = new Map<string, Decimal>();
    const onHandByLocation = new Map<string, Decimal>();
    let totalStockQty = new Decimal(0);
    let rawMaterialStockQty = new Decimal(0);
    let finishedGoodsStockQty = new Decimal(0);

    for (const b of balances) {
      if (!b.item.isActive) continue;
      const onHand = new Decimal(b.quantityOnHand.toString());
      const avail = Decimal.max(onHand.minus(b.quantityReserved.toString()), 0);
      totalStockQty = totalStockQty.plus(onHand);
      if (b.item.itemType === 'RAW_MATERIAL') rawMaterialStockQty = rawMaterialStockQty.plus(onHand);
      if (b.item.itemType === 'FINISHED_GOOD') finishedGoodsStockQty = finishedGoodsStockQty.plus(onHand);

      availByItem.set(b.itemId, (availByItem.get(b.itemId) ?? new Decimal(0)).plus(avail));
      onHandByType.set(b.item.itemType, (onHandByType.get(b.item.itemType) ?? new Decimal(0)).plus(onHand));
      onHandByLocation.set(b.location.name, (onHandByLocation.get(b.location.name) ?? new Decimal(0)).plus(onHand));
    }

    const zeroStockItems: Array<{ id: string; name: string; sku: string | null; itemType: string; uom: string }> = [];
    let lowCount = 0;
    let healthyCount = 0;

    for (const it of activeItems) {
      const avail = availByItem.get(it.id) ?? new Decimal(0);
      const minLvl = new Decimal(it.minStockLevel?.toString() || '0');
      if (avail.lte(0)) {
        zeroStockItems.push({ id: it.id, name: it.name, sku: it.sku, itemType: it.itemType, uom: it.uom.code });
      } else if (minLvl.gt(0) && avail.lte(minLvl)) {
        lowCount++;
      } else {
        healthyCount++;
      }
    }

    const INWARD_TYPES = new Set([
      'OPENING_STOCK',
      'PURCHASE_RECEIPT',
      'FINISHED_GOODS_RECEIPT',
      'MATERIAL_RETURN',
      'WAREHOUSE_TRANSFER_IN',
      'FACTORY_TRANSFER_IN',
      'SALES_RETURN',
      'STOCK_ADJUSTMENT_IN',
    ]);
    const dayKey = (d: Date) => d.toISOString().slice(0, 10);
    const moveMap = new Map<string, { inward: Decimal; outward: Decimal }>();
    for (const t of rangeTxns) {
      const k = dayKey(t.transactionDate);
      const cur = moveMap.get(k) ?? { inward: new Decimal(0), outward: new Decimal(0) };
      const qty = new Decimal(t.quantity.toString()).abs();
      if (INWARD_TYPES.has(t.transactionType)) cur.inward = cur.inward.plus(qty);
      else cur.outward = cur.outward.plus(qty);
      moveMap.set(k, cur);
    }
    const stockMovement = Array.from(moveMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({
        date,
        inward: Number(v.inward.toFixed(2)),
        outward: Number(v.outward.toFixed(2)),
      }));

    // Build last 6 months consumption buckets
    const monthBuckets = new Map<string, { label: string; consumed: Decimal; dispatched: Decimal }>();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
      monthBuckets.set(key, { label, consumed: new Decimal(0), dispatched: new Decimal(0) });
    }
    for (const t of consumptionTxns) {
      const key = `${t.transactionDate.getFullYear()}-${String(t.transactionDate.getMonth() + 1).padStart(2, '0')}`;
      const bucket = monthBuckets.get(key);
      if (!bucket) continue;
      const qty = new Decimal(t.quantity.toString()).abs();
      if (t.transactionType === 'DISPATCH') bucket.dispatched = bucket.dispatched.plus(qty);
      else bucket.consumed = bucket.consumed.plus(qty);
    }
    const monthlyConsumption = Array.from(monthBuckets.values()).map((b) => ({
      month: b.label,
      consumed: Number(b.consumed.toFixed(2)),
      dispatched: Number(b.dispatched.toFixed(2)),
      total: Number(b.consumed.plus(b.dispatched).toFixed(2)),
    }));

    return {
      dateRange: { from: win.from.toISOString(), to: win.to.toISOString(), label: win.label },
      summary: {
        totalStockQuantity: Number(totalStockQty.toFixed(2)),
        rawMaterialStock: Number(rawMaterialStockQty.toFixed(2)),
        finishedGoodsStock: Number(finishedGoodsStockQty.toFixed(2)),
        lowStockCount: lowStock.count,
        zeroStockCount: zeroStockItems.length,
        healthyStockCount: healthyCount,
        totalActiveItems: activeItems.length,
      },
      stockByType: Array.from(onHandByType.entries()).map(([type, qty]) => ({
        type,
        label: type.replace(/_/g, ' '),
        quantity: Number(qty.toFixed(2)),
      })),
      stockByLocation: Array.from(onHandByLocation.entries()).map(([location, qty]) => ({
        location,
        quantity: Number(qty.toFixed(2)),
      })),
      stockHealth: [
        { name: 'Healthy Stock', count: healthyCount },
        { name: 'Low Stock', count: Math.max(lowCount, lowStock.count) },
        { name: 'Zero Stock', count: zeroStockItems.length },
      ],
      stockMovement,
      monthlyConsumption,
      lowStockItems: lowStock.alerts.slice(0, 10),
      zeroStockItems: zeroStockItems.slice(0, 10),
    };
  }

  /**
   * Real database-backed Accountant / Finance analytics & charts (Total Sales, Total Purchases,
   * Paid/Pending Invoices, Outstanding Credit, Monthly Revenue, Payment Collection Trends).
   */
  async getAccountantAnalytics(range?: string, dateFrom?: string, dateTo?: string) {
    const win = this.resolveDateRange(range, dateFrom, dateTo);
    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1, 0, 0, 0, 0);

    const [allInvoices, rangeInvoices, rangePurchases, rangePayments, sixMonthInvoices, sixMonthPurchases, sixMonthPayments, dealerOutstanding] =
      await Promise.all([
        this.prisma.salesInvoice.findMany({
          where: { status: { not: 'VOID' } },
          select: { status: true, totalAmount: true, paidAmount: true, outstandingAmount: true, dueDate: true },
        }),
        this.prisma.salesInvoice.findMany({
          where: { status: { not: 'VOID' }, invoiceDate: { gte: win.from, lte: win.to } },
          select: { invoiceDate: true, totalAmount: true },
          orderBy: { invoiceDate: 'asc' },
        }),
        this.prisma.purchaseOrder.findMany({
          where: { status: { not: 'CANCELLED' }, orderDate: { gte: win.from, lte: win.to } },
          select: { orderDate: true, totalAmount: true },
        }),
        this.prisma.payment.findMany({
          where: { verificationStatus: { not: 'REVERSED' }, paymentDate: { gte: win.from, lte: win.to } },
          select: { paymentDate: true, amount: true, paymentMode: true },
          orderBy: { paymentDate: 'asc' },
        }),
        this.prisma.salesInvoice.findMany({
          where: { status: { not: 'VOID' }, invoiceDate: { gte: sixMonthsAgo, lte: now } },
          select: { invoiceDate: true, totalAmount: true },
        }),
        this.prisma.purchaseOrder.findMany({
          where: { status: { not: 'CANCELLED' }, orderDate: { gte: sixMonthsAgo, lte: now } },
          select: { orderDate: true, totalAmount: true },
        }),
        this.prisma.payment.findMany({
          where: { verificationStatus: { not: 'REVERSED' }, paymentDate: { gte: sixMonthsAgo, lte: now } },
          select: { paymentDate: true, amount: true },
        }),
        this.prisma.dealer.aggregate({
          where: { outstandingBalance: { gt: 0 } },
          _sum: { outstandingBalance: true },
        }),
      ]);

    let paidCount = 0;
    let paidAmt = new Decimal(0);
    let partialCount = 0;
    let partialAmt = new Decimal(0);
    let unpaidCount = 0;
    let unpaidAmt = new Decimal(0);
    let overdueCount = 0;
    let overdueAmt = new Decimal(0);

    for (const inv of allInvoices) {
      const tot = new Decimal(inv.totalAmount.toString());
      const out = new Decimal(inv.outstandingAmount.toString());
      if (inv.status === 'PAID' || out.lte(0)) {
        paidCount++;
        paidAmt = paidAmt.plus(tot);
      } else if (inv.status === 'PARTIALLY_PAID') {
        partialCount++;
        partialAmt = partialAmt.plus(out);
      } else if (inv.status === 'OVERDUE' || inv.dueDate < now) {
        overdueCount++;
        overdueAmt = overdueAmt.plus(out);
      } else {
        unpaidCount++;
        unpaidAmt = unpaidAmt.plus(out);
      }
    }

    const totalSalesRange = rangeInvoices.reduce((s, i) => s.plus(i.totalAmount.toString()), new Decimal(0));
    const totalPurchasesRange = rangePurchases.reduce((s, p) => s.plus(p.totalAmount.toString()), new Decimal(0));
    const totalCollectionsRange = rangePayments.reduce((s, p) => s.plus(p.amount.toString()), new Decimal(0));
    const outstandingCredit = new Decimal(dealerOutstanding._sum.outstandingBalance?.toString() || '0');

    // Last 6 months monthly revenue, purchases & collections
    const monthBuckets = new Map<string, { month: string; revenue: Decimal; purchases: Decimal; collections: Decimal }>();
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      monthBuckets.set(key, {
        month: dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }),
        revenue: new Decimal(0),
        purchases: new Decimal(0),
        collections: new Decimal(0),
      });
    }
    const mKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    for (const inv of sixMonthInvoices) {
      const b = monthBuckets.get(mKey(inv.invoiceDate));
      if (b) b.revenue = b.revenue.plus(inv.totalAmount.toString());
    }
    for (const po of sixMonthPurchases) {
      const b = monthBuckets.get(mKey(po.orderDate));
      if (b) b.purchases = b.purchases.plus(po.totalAmount.toString());
    }
    for (const pay of sixMonthPayments) {
      const b = monthBuckets.get(mKey(pay.paymentDate));
      if (b) b.collections = b.collections.plus(pay.amount.toString());
    }

    const monthlyRevenueAndPurchases = Array.from(monthBuckets.values()).map((b) => ({
      month: b.month,
      revenue: Number(b.revenue.toFixed(2)),
      purchases: Number(b.purchases.toFixed(2)),
      collections: Number(b.collections.toFixed(2)),
    }));

    // Daily payment collection trend within selected range
    const dayKey = (d: Date) => d.toISOString().slice(0, 10);
    const payDayMap = new Map<string, Decimal>();
    const modeMap = new Map<string, { amount: Decimal; count: number }>();
    for (const p of rangePayments) {
      const k = dayKey(p.paymentDate);
      payDayMap.set(k, (payDayMap.get(k) ?? new Decimal(0)).plus(p.amount.toString()));
      const m = modeMap.get(p.paymentMode) ?? { amount: new Decimal(0), count: 0 };
      m.amount = m.amount.plus(p.amount.toString());
      m.count += 1;
      modeMap.set(p.paymentMode, m);
    }
    const paymentCollectionTrend = Array.from(payDayMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, amt]) => ({ date, collected: Number(amt.toFixed(2)) }));

    return {
      dateRange: { from: win.from.toISOString(), to: win.to.toISOString(), label: win.label },
      summary: {
        totalSales: Number(totalSalesRange.toFixed(2)),
        totalPurchases: Number(totalPurchasesRange.toFixed(2)),
        totalCollected: Number(totalCollectionsRange.toFixed(2)),
        paidInvoicesCount: paidCount,
        paidInvoicesAmount: Number(paidAmt.toFixed(2)),
        pendingInvoicesCount: partialCount + unpaidCount + overdueCount,
        pendingInvoicesAmount: Number(partialAmt.plus(unpaidAmt).plus(overdueAmt).toFixed(2)),
        outstandingCredit: Number(outstandingCredit.toFixed(2)),
      },
      invoiceStatusBreakdown: [
        { status: 'Paid', count: paidCount, amount: Number(paidAmt.toFixed(2)) },
        { status: 'Partially Paid', count: partialCount, amount: Number(partialAmt.toFixed(2)) },
        { status: 'Credit / Unpaid', count: unpaidCount, amount: Number(unpaidAmt.toFixed(2)) },
        { status: 'Overdue', count: overdueCount, amount: Number(overdueAmt.toFixed(2)) },
      ],
      monthlyRevenueAndPurchases,
      paymentCollectionTrend,
      paymentModeBreakdown: Array.from(modeMap.entries()).map(([mode, v]) => ({
        mode: mode.replace(/_/g, ' '),
        amount: Number(v.amount.toFixed(2)),
        count: v.count,
      })),
    };
  }

  private async getDashboardCharts(win: DateWindow) {
    const [invoices, payments, production, materialIssues, scrap, balances, dealerSales] =
      await Promise.all([
        this.prisma.salesInvoice.findMany({
          where: { status: { not: 'VOID' }, invoiceDate: { gte: win.from, lte: win.to } },
          select: { invoiceDate: true, totalAmount: true },
          orderBy: { invoiceDate: 'asc' },
        }),
        this.prisma.payment.findMany({
          where: {
            verificationStatus: { not: 'REVERSED' },
            paymentDate: { gte: win.from, lte: win.to },
          },
          select: { paymentDate: true, amount: true },
          orderBy: { paymentDate: 'asc' },
        }),
        this.prisma.productionRecord.findMany({
          where: { recordType: 'OUTPUT', recordedAt: { gte: win.from, lte: win.to } },
          select: { recordedAt: true, goodQuantity: true, rejectedQuantity: true },
          orderBy: { recordedAt: 'asc' },
        }),
        this.prisma.materialIssue.findMany({
          where: { issuedAt: { gte: win.from, lte: win.to } },
          include: { item: { select: { name: true } } },
        }),
        this.prisma.scrapRecord.findMany({
          where: { status: { not: 'REJECTED' }, recordedAt: { gte: win.from, lte: win.to } },
          select: { recordedAt: true, quantity: true, category: true },
          orderBy: { recordedAt: 'asc' },
        }),
        this.prisma.inventoryBalance.findMany({
          include: {
            item: { select: { itemType: true } },
            location: { select: { name: true } },
          },
        }),
        this.prisma.salesInvoice.groupBy({
          by: ['dealerId'],
          where: { status: { not: 'VOID' }, invoiceDate: { gte: win.from, lte: win.to } },
          _sum: { totalAmount: true },
          orderBy: { _sum: { totalAmount: 'desc' } },
          take: 8,
        }),
      ]);

    const dayKey = (d: Date) => d.toISOString().slice(0, 10);

    const salesByDay = new Map<string, Decimal>();
    for (const inv of invoices) {
      const k = dayKey(inv.invoiceDate);
      salesByDay.set(k, (salesByDay.get(k) ?? new Decimal(0)).plus(inv.totalAmount.toString()));
    }

    const cashByDay = new Map<string, Decimal>();
    for (const pay of payments) {
      const k = dayKey(pay.paymentDate);
      cashByDay.set(k, (cashByDay.get(k) ?? new Decimal(0)).plus(pay.amount.toString()));
    }

    const allDays = Array.from(new Set([...salesByDay.keys(), ...cashByDay.keys()])).sort();
    const salesAndCollection = allDays.map((date) => ({
      date,
      salesRevenue: Number((salesByDay.get(date) ?? new Decimal(0)).toFixed(2)),
      cashCollected: Number((cashByDay.get(date) ?? new Decimal(0)).toFixed(2)),
    }));

    const prodByDay = new Map<string, { good: Decimal; rejected: Decimal }>();
    for (const p of production) {
      const k = dayKey(p.recordedAt);
      const cur = prodByDay.get(k) ?? { good: new Decimal(0), rejected: new Decimal(0) };
      cur.good = cur.good.plus(p.goodQuantity.toString());
      cur.rejected = cur.rejected.plus(p.rejectedQuantity.toString());
      prodByDay.set(k, cur);
    }
    const productionTrend = Array.from(prodByDay.entries()).map(([date, v]) => ({
      date,
      goodQuantity: Number(v.good.toFixed(2)),
      rejectedQuantity: Number(v.rejected.toFixed(2)),
    }));

    const matMap = new Map<string, Decimal>();
    for (const mi of materialIssues) {
      matMap.set(mi.item.name, (matMap.get(mi.item.name) ?? new Decimal(0)).plus(mi.quantity.toString()));
    }
    const rawMaterialConsumption = Array.from(matMap.entries())
      .map(([material, quantity]) => ({ material, quantity: Number(quantity.toFixed(2)) }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 8);

    const scrapByDay = new Map<string, Decimal>();
    for (const s of scrap) {
      const k = dayKey(s.recordedAt);
      scrapByDay.set(k, (scrapByDay.get(k) ?? new Decimal(0)).plus(s.quantity.toString()));
    }
    const scrapTrend = Array.from(scrapByDay.entries()).map(([date, qty]) => ({
      date,
      quantity: Number(qty.toFixed(2)),
    }));

    const invByType = new Map<string, Decimal>();
    for (const b of balances) {
      const t = b.item.itemType;
      invByType.set(t, (invByType.get(t) ?? new Decimal(0)).plus(b.quantityOnHand.toString()));
    }
    const inventoryOverview = Array.from(invByType.entries()).map(([type, quantity]) => ({
      type,
      quantity: Number(quantity.toFixed(2)),
    }));

    const dealerIds = dealerSales.map((d) => d.dealerId);
    const dealers = await this.prisma.dealer.findMany({
      where: { id: { in: dealerIds } },
      select: { id: true, businessName: true, outstandingBalance: true },
    });
    const dMap = new Map(dealers.map((d) => [d.id, d]));
    const dealerPerformance = dealerSales.map((ds) => ({
      dealerName: dMap.get(ds.dealerId)?.businessName || 'Unknown',
      salesAmount: Number(new Decimal(ds._sum.totalAmount?.toString() ?? '0').toFixed(2)),
      outstandingAmount: Number(new Decimal(dMap.get(ds.dealerId)?.outstandingBalance?.toString() ?? '0').toFixed(2)),
    }));

    return {
      salesAndCollection,
      productionTrend,
      rawMaterialConsumption,
      scrapTrend,
      inventoryOverview,
      dealerPerformance,
    };
  }
}
