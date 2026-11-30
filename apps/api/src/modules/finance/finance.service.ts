import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  InvoiceStatus,
  LedgerEntryType,
  PaymentMode,
  PaymentVerificationStatus,
} from '@prisma/client';
import Decimal from 'decimal.js';
import * as QRCode from 'qrcode';
import { PaginationQuery, ROLES } from '@erp/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/services/sequence.service';
import { AuditService } from '../../common/services/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SettingsService } from '../settings/settings.service';
import { AuthenticatedUser } from '../../common/types/auth-user.type';
import { DealerLedgerService } from './dealer-ledger.service';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
    private readonly dealerLedger: DealerLedgerService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    private readonly settingsService: SettingsService,
  ) {}

  private computeInvoiceStatus(
    total: Decimal,
    paid: Decimal,
    dueDate: Date,
  ): { outstanding: Decimal; creditAmount: Decimal; status: InvoiceStatus } {
    const outstanding = Decimal.max(total.minus(paid), 0).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    let status: InvoiceStatus;
    if (outstanding.lte(0)) {
      status = InvoiceStatus.PAID;
    } else if (paid.gt(0)) {
      status = InvoiceStatus.PARTIALLY_PAID;
    } else if (dueDate < new Date()) {
      status = InvoiceStatus.OVERDUE;
    } else {
      status = InvoiceStatus.ISSUED;
    }
    return { outstanding, creditAmount: outstanding, status };
  }

  private isDealerOnly(actor: AuthenticatedUser): boolean {
    return (
      actor.roles.includes(ROLES.DEALER) &&
      !actor.roles.some((r) =>
        ([ROLES.SUPER_ADMIN, ROLES.ADMIN_MANAGER, ROLES.ACCOUNTANT] as string[]).includes(r),
      )
    );
  }

  private assertDealerScope(dealerId: string, actor: AuthenticatedUser) {
    if (this.isDealerOnly(actor) && actor.dealerId !== dealerId) {
      throw new ForbiddenException('Access denied to another dealer’s financial records.');
    }
  }

  async listInvoices(
    query: PaginationQuery & { dealerId?: string; status?: string },
    actor: AuthenticatedUser,
  ) {
    const where: any = {};
    if (this.isDealerOnly(actor)) {
      where.dealerId = actor.dealerId;
    } else if (query.dealerId) {
      where.dealerId = query.dealerId;
    }
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
        { dealer: { businessName: { contains: query.search, mode: 'insensitive' } } },
        { dealer: { dealerCode: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      where.invoiceDate = {};
      if (query.dateFrom) where.invoiceDate.gte = new Date(query.dateFrom);
      if (query.dateTo) where.invoiceDate.lte = new Date(query.dateTo);
    }

    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { invoiceDate: 'desc' },
        include: {
          dealer: { select: { id: true, dealerCode: true, businessName: true } },
          order: { select: { id: true, orderNumber: true } },
          dispatch: { select: { id: true, dispatchNumber: true } },
        },
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async findInvoice(invoiceId: string, actor: AuthenticatedUser) {
    const inv = await this.prisma.salesInvoice.findUnique({
      where: { id: invoiceId },
      include: {
        dealer: { include: { addresses: { where: { isDefault: true }, take: 1 } } },
        order: { select: { id: true, orderNumber: true, status: true } },
        dispatch: { include: { sourceLocation: true } },
        items: { include: { item: { include: { uom: true } } } },
        allocations: {
          orderBy: { allocatedAt: 'desc' },
          include: {
            payment: {
              select: {
                id: true,
                paymentNumber: true,
                receiptNumber: true,
                paymentDate: true,
                paymentMode: true,
                transactionRef: true,
                amount: true,
                notes: true,
                verificationStatus: true,
              },
            },
          },
        },
        creditNotes: { orderBy: { issueDate: 'desc' } },
        revisions: { orderBy: { revisionNumber: 'desc' }, take: 25 },
      },
    });
    if (!inv) throw new NotFoundException('Sales invoice not found.');
    this.assertDealerScope(inv.dealerId, actor);
    return inv;
  }

  async getInvoicePaymentQr(invoiceId: string, actor: AuthenticatedUser) {
    const inv = await this.findInvoice(invoiceId, actor);
    const settings = await this.settingsService.getAll();
    const upiId = String(settings.upiId || '').trim();
    const payeeName = String(settings.upiPayeeName || settings.businessName || 'Business ERP').trim();
    const payable = new Decimal(inv.outstandingAmount.toString()).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    if (inv.status === InvoiceStatus.VOID) {
      return {
        enabled: false,
        disabledReason: 'Invoice is cancelled/void. Payments are blocked for cancelled invoices.',
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        payableAmount: '0.00',
        upiId: upiId || null,
        upiUri: null,
        qrDataUrl: null,
      };
    }

    if (payable.lte(0) || inv.status === InvoiceStatus.PAID) {
      return {
        enabled: false,
        disabledReason: 'Invoice is already paid in full.',
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        payableAmount: '0.00',
        upiId: upiId || null,
        upiUri: null,
        qrDataUrl: null,
      };
    }

    if (!upiId || !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/.test(upiId)) {
      return {
        enabled: false,
        disabledReason: 'Configure a valid Company UPI Payment ID in Business Settings to enable QR payments.',
        invoiceNumber: inv.invoiceNumber,
        status: inv.status,
        payableAmount: payable.toFixed(2),
        upiId: upiId || null,
        upiUri: null,
        qrDataUrl: null,
      };
    }

    const params = new URLSearchParams({
      pa: upiId,
      pn: payeeName,
      am: payable.toFixed(2),
      cu: 'INR',
      tn: `Invoice ${inv.invoiceNumber}`,
      tr: inv.invoiceNumber,
    });
    const upiUri = `upi://pay?${params.toString()}`;
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 220,
    });

    return {
      enabled: true,
      disabledReason: null,
      invoiceNumber: inv.invoiceNumber,
      status: inv.status,
      payableAmount: payable.toFixed(2),
      upiId,
      payeeName,
      upiUri,
      qrDataUrl,
    };
  }

  async createInvoice(
    input: {
      dealerId: string;
      orderId?: string | null;
      invoiceDate?: string;
      dueDate?: string;
      discountPercent?: number;
      paymentTerms?: string | null;
      notes?: string | null;
      initialPayment?: {
        amount: string;
        paymentMode: PaymentMode;
        paymentDate?: string;
        transactionRef?: string | null;
        notes?: string | null;
      } | null;
      items: Array<{
        itemId: string;
        description?: string;
        quantity: string;
        unitRate: string;
        taxRate?: number;
      }>;
    },
    actor: AuthenticatedUser,
  ) {
    const dealer = await this.prisma.dealer.findUnique({ where: { id: input.dealerId } });
    if (!dealer) throw new NotFoundException('Dealer not found.');

    const itemIds = Array.from(new Set(input.items.map((i) => i.itemId)));
    const dbItems = await this.prisma.item.findMany({ where: { id: { in: itemIds } } });
    const itemMap = new Map(dbItems.map((i) => [i.id, i]));
    if (dbItems.length !== itemIds.length) {
      throw new BadRequestException('One or more selected items do not exist.');
    }

    const settings = await this.settingsService.getAll();
    const gstEnabled = Boolean(settings.gstEnabled ?? true);
    const discountPct = new Decimal(input.discountPercent ?? 0);

    let grossSubtotal = new Decimal(0);
    let totalTax = new Decimal(0);
    let totalDiscount = new Decimal(0);

    const preparedItems = input.items.map((line) => {
      const dbItem = itemMap.get(line.itemId)!;
      const qty = new Decimal(line.quantity);
      const rate = new Decimal(line.unitRate);
      if (qty.lte(0)) throw new BadRequestException('Item quantity must be positive.');
      if (rate.lt(0)) throw new BadRequestException('Item rate cannot be negative.');

      const grossLine = qty.mul(rate);
      const lineDiscount = grossLine.mul(discountPct).div(100);
      const taxable = grossLine.minus(lineDiscount);
      const taxRate = gstEnabled ? new Decimal(line.taxRate ?? Number(dbItem.defaultTaxRate ?? 0)) : new Decimal(0);
      const taxAmount = taxable.mul(taxRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineTotal = taxable.plus(taxAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

      grossSubtotal = grossSubtotal.plus(grossLine);
      totalDiscount = totalDiscount.plus(lineDiscount);
      totalTax = totalTax.plus(taxAmount);

      return {
        itemId: dbItem.id,
        description: line.description?.trim() || dbItem.name,
        quantity: qty.toFixed(4),
        unitRate: rate.toFixed(2),
        taxRate: taxRate.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
        unitCost: dbItem.standardCost.toString(),
      };
    });

    const subtotal = grossSubtotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const discountAmount = totalDiscount.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const taxAmount = totalTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const totalAmount = subtotal.minus(discountAmount).plus(taxAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const invoiceDate = input.invoiceDate ? new Date(input.invoiceDate) : new Date();
    const dueDate = input.dueDate
      ? new Date(input.dueDate)
      : new Date(invoiceDate.getTime() + (dealer.paymentTermsDays || 30) * 86400000);

    const initialPaid = input.initialPayment ? new Decimal(input.initialPayment.amount) : new Decimal(0);
    if (initialPaid.lt(0) || initialPaid.gt(totalAmount)) {
      throw new BadRequestException('Initial payment amount must be between 0 and invoice total.');
    }

    const { outstanding, creditAmount, status } = this.computeInvoiceStatus(totalAmount, initialPaid, dueDate);

    return this.prisma.runInTransaction(async (tx) => {
      const invoiceNumber = await this.sequenceService.next('INVOICE', tx);
      const invoice = await tx.salesInvoice.create({
        data: {
          invoiceNumber,
          dealerId: dealer.id,
          orderId: input.orderId || null,
          invoiceDate,
          dueDate,
          subtotal: subtotal.toFixed(2),
          discountPercent: discountPct.toFixed(2),
          discountAmount: discountAmount.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paidAmount: initialPaid.toFixed(2),
          outstandingAmount: outstanding.toFixed(2),
          creditAmount: creditAmount.toFixed(2),
          status,
          paymentTerms: input.paymentTerms || dealer.paymentTermsLabel || `Net ${dealer.paymentTermsDays} Days`,
          issuedById: actor.userId,
          notes: input.notes || null,
          items: { create: preparedItems },
        },
        include: {
          dealer: { select: { id: true, dealerCode: true, businessName: true } },
          items: { include: { item: { include: { uom: true } } } },
        },
      });

      await this.dealerLedger.postEntry(tx, {
        dealerId: dealer.id,
        entryType: LedgerEntryType.SALES_INVOICE,
        referenceType: 'SalesInvoice',
        referenceId: invoice.id,
        referenceNumber: invoice.invoiceNumber,
        debitAmount: totalAmount,
        description: `Sales Invoice ${invoice.invoiceNumber}`,
        createdById: actor.userId,
      });

      if (initialPaid.gt(0) && input.initialPayment) {
        const paymentNumber = await this.sequenceService.next('PAYMENT', tx);
        const receiptNumber = await this.sequenceService.next('RECEIPT', tx);
        const payment = await tx.payment.create({
          data: {
            paymentNumber,
            receiptNumber,
            dealerId: dealer.id,
            paymentDate: input.initialPayment.paymentDate ? new Date(input.initialPayment.paymentDate) : invoiceDate,
            amount: initialPaid.toFixed(2),
            unallocatedAmount: '0.00',
            paymentMode: input.initialPayment.paymentMode,
            transactionRef: input.initialPayment.transactionRef || `INV-${invoiceNumber}`,
            verificationStatus: PaymentVerificationStatus.VERIFIED,
            verifiedById: actor.userId,
            verifiedAt: new Date(),
            recordedById: actor.userId,
            notes: input.initialPayment.notes || `Initial payment on ${invoiceNumber}`,
            allocations: {
              create: {
                invoiceId: invoice.id,
                allocatedAmount: initialPaid.toFixed(2),
              },
            },
          },
        });

        await this.dealerLedger.postEntry(tx, {
          dealerId: dealer.id,
          entryType: LedgerEntryType.PAYMENT,
          referenceType: 'Payment',
          referenceId: payment.id,
          referenceNumber: receiptNumber,
          creditAmount: initialPaid,
          description: `Payment ${receiptNumber} (${input.initialPayment.paymentMode}) for ${invoiceNumber}`,
          createdById: actor.userId,
        });
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'INVOICE_GENERATED',
          entityType: 'SalesInvoice',
          entityId: invoice.id,
          referenceNo: invoice.invoiceNumber,
          afterValue: {
            dealerId: dealer.id,
            totalAmount: invoice.totalAmount.toString(),
            paidAmount: invoice.paidAmount.toString(),
            outstandingAmount: invoice.outstandingAmount.toString(),
            status: invoice.status,
          },
        },
        tx,
      );

      this.realtime.emitToRoles([ROLES.SUPER_ADMIN, ROLES.ACCOUNTANT], 'invoice.created', {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        totalAmount: invoice.totalAmount.toString(),
      });

      return invoice;
    });
  }

  async updateInvoice(
    invoiceId: string,
    input: {
      dueDate?: string;
      paymentTerms?: string | null;
      notes?: string | null;
      discountPercent?: number;
      totalAmountOverride?: string;
      paidAmountAdjustment?: {
        newPaidAmount: string;
        paymentMode: PaymentMode;
        paymentDate?: string;
        transactionRef?: string | null;
        notes?: string | null;
      };
      items?: Array<{
        itemId: string;
        description?: string;
        quantity: string;
        unitRate: string;
        taxRate?: number;
      }>;
      revisionReason: string;
    },
    actor: AuthenticatedUser,
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.salesInvoice.findUnique({
        where: { id: invoiceId },
        include: {
          items: true,
          dealer: true,
          allocations: { include: { payment: true } },
        },
      });
      if (!existing) throw new NotFoundException('Sales invoice not found.');
      if (existing.status === InvoiceStatus.VOID) {
        throw new BadRequestException('Cannot edit a voided/cancelled invoice.');
      }

      const oldTotal = new Decimal(existing.totalAmount.toString());
      const oldPaid = new Decimal(existing.paidAmount.toString());
      const beforeSnapshot = {
        subtotal: existing.subtotal.toString(),
        discountPercent: existing.discountPercent.toString(),
        discountAmount: existing.discountAmount.toString(),
        taxAmount: existing.taxAmount.toString(),
        totalAmount: existing.totalAmount.toString(),
        paidAmount: existing.paidAmount.toString(),
        outstandingAmount: existing.outstandingAmount.toString(),
        creditAmount: existing.creditAmount.toString(),
        status: existing.status,
        dueDate: existing.dueDate.toISOString(),
        paymentTerms: existing.paymentTerms,
        notes: existing.notes,
        isFinalized: existing.isFinalized,
        revisionNumber: existing.revisionNumber,
      };

      const isChangingTotal = Boolean(input.items || input.totalAmountOverride !== undefined || input.discountPercent !== undefined);
      if (existing.isFinalized && isChangingTotal && !actor.roles.includes(ROLES.SUPER_ADMIN)) {
        throw new ForbiddenException(
          'This invoice is finalized. Only Owner / Super Admin can revise finalized invoice totals, or issue a Credit Note instead.',
        );
      }

      let newSubtotal = new Decimal(existing.subtotal.toString());
      let newDiscountPct = new Decimal(
        input.discountPercent !== undefined ? input.discountPercent : existing.discountPercent.toString(),
      );
      let newDiscountAmt = new Decimal(existing.discountAmount.toString());
      let newTaxAmt = new Decimal(existing.taxAmount.toString());
      let newTotal = oldTotal;
      let preparedItems: any[] | null = null;

      if (input.items && input.items.length > 0) {
        const itemIds = Array.from(new Set(input.items.map((i) => i.itemId)));
        const dbItems = await tx.item.findMany({ where: { id: { in: itemIds } } });
        const itemMap = new Map(dbItems.map((i) => [i.id, i]));
        if (dbItems.length !== itemIds.length) {
          throw new BadRequestException('One or more invoice items are invalid.');
        }

        let grossSub = new Decimal(0);
        let totDisc = new Decimal(0);
        let totTax = new Decimal(0);

        preparedItems = input.items.map((line) => {
          const dbItem = itemMap.get(line.itemId)!;
          const qty = new Decimal(line.quantity);
          const rate = new Decimal(line.unitRate);
          const gross = qty.mul(rate);
          const disc = gross.mul(newDiscountPct).div(100);
          const taxable = gross.minus(disc);
          const taxRate = new Decimal(line.taxRate ?? 0);
          const tax = taxable.mul(taxRate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
          const lineTotal = taxable.plus(tax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

          grossSub = grossSub.plus(gross);
          totDisc = totDisc.plus(disc);
          totTax = totTax.plus(tax);

          return {
            itemId: dbItem.id,
            description: line.description?.trim() || dbItem.name,
            quantity: qty.toFixed(4),
            unitRate: rate.toFixed(2),
            taxRate: taxRate.toFixed(2),
            taxAmount: tax.toFixed(2),
            lineTotal: lineTotal.toFixed(2),
            unitCost: dbItem.standardCost.toString(),
          };
        });

        newSubtotal = grossSub.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        newDiscountAmt = totDisc.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        newTaxAmt = totTax.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        newTotal = newSubtotal.minus(newDiscountAmt).plus(newTaxAmt).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      } else if (input.totalAmountOverride !== undefined) {
        newTotal = new Decimal(input.totalAmountOverride).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (newTotal.lt(0)) throw new BadRequestException('Invoice total cannot be negative.');
        // Keep subtotal consistent when total is directly adjusted before finalization
        const impliedSubtotal = Decimal.max(newTotal.minus(newTaxAmt).plus(newDiscountAmt), 0);
        newSubtotal = impliedSubtotal.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      }

      const newPaid = input.paidAmountAdjustment
        ? new Decimal(input.paidAmountAdjustment.newPaidAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        : oldPaid;

      if (newPaid.lt(0)) {
        throw new BadRequestException('Amount paid cannot be negative.');
      }
      if (newTotal.lt(newPaid)) {
        throw new BadRequestException(
          `Invoice total (${newTotal.toFixed(2)}) cannot be less than amount paid (${newPaid.toFixed(2)}). Reverse or adjust payment first.`,
        );
      }

      const dueDate = input.dueDate ? new Date(input.dueDate) : existing.dueDate;
      const { outstanding, creditAmount, status } = this.computeInvoiceStatus(newTotal, newPaid, dueDate);

      // Reconcile ledger for total amount change (append-only compensating entry)
      const totalDelta = newTotal.minus(oldTotal);
      if (!totalDelta.isZero()) {
        if (totalDelta.gt(0)) {
          await this.dealerLedger.postEntry(tx, {
            dealerId: existing.dealerId,
            entryType: LedgerEntryType.DEBIT_ADJUSTMENT,
            referenceType: 'SalesInvoice',
            referenceId: existing.id,
            referenceNumber: existing.invoiceNumber,
            debitAmount: totalDelta,
            description: `Invoice ${existing.invoiceNumber} revised (+${totalDelta.toFixed(2)}): ${input.revisionReason}`,
            createdById: actor.userId,
          });
        } else {
          await this.dealerLedger.postEntry(tx, {
            dealerId: existing.dealerId,
            entryType: LedgerEntryType.CREDIT_ADJUSTMENT,
            referenceType: 'SalesInvoice',
            referenceId: existing.id,
            referenceNumber: existing.invoiceNumber,
            creditAmount: totalDelta.abs(),
            description: `Invoice ${existing.invoiceNumber} revised (-${totalDelta.abs().toFixed(2)}): ${input.revisionReason}`,
            createdById: actor.userId,
          });
        }
      }

      // Reconcile ledger & payment history for paid amount change
      const paidDelta = newPaid.minus(oldPaid);
      if (!paidDelta.isZero() && input.paidAmountAdjustment) {
        if (paidDelta.gt(0)) {
          const paymentNumber = await this.sequenceService.next('PAYMENT', tx);
          const receiptNumber = await this.sequenceService.next('RECEIPT', tx);
          const payment = await tx.payment.create({
            data: {
              paymentNumber,
              receiptNumber,
              dealerId: existing.dealerId,
              paymentDate: input.paidAmountAdjustment.paymentDate
                ? new Date(input.paidAmountAdjustment.paymentDate)
                : new Date(),
              amount: paidDelta.toFixed(2),
              unallocatedAmount: '0.00',
              paymentMode: input.paidAmountAdjustment.paymentMode,
              transactionRef: input.paidAmountAdjustment.transactionRef || `ADJ-${existing.invoiceNumber}`,
              verificationStatus: PaymentVerificationStatus.VERIFIED,
              verifiedById: actor.userId,
              verifiedAt: new Date(),
              recordedById: actor.userId,
              notes: input.paidAmountAdjustment.notes || `Payment update: ${input.revisionReason}`,
              allocations: {
                create: {
                  invoiceId: existing.id,
                  allocatedAmount: paidDelta.toFixed(2),
                },
              },
            },
          });

          await this.dealerLedger.postEntry(tx, {
            dealerId: existing.dealerId,
            entryType: LedgerEntryType.PAYMENT,
            referenceType: 'Payment',
            referenceId: payment.id,
            referenceNumber: receiptNumber,
            creditAmount: paidDelta,
            description: `Payment ${receiptNumber} (${input.paidAmountAdjustment.paymentMode}) on ${existing.invoiceNumber}`,
            createdById: actor.userId,
          });
        } else {
          // Paid amount reduced -> post debit adjustment to dealer ledger (never silently erase old receipts)
          await this.dealerLedger.postEntry(tx, {
            dealerId: existing.dealerId,
            entryType: LedgerEntryType.DEBIT_ADJUSTMENT,
            referenceType: 'SalesInvoice',
            referenceId: existing.id,
            referenceNumber: existing.invoiceNumber,
            debitAmount: paidDelta.abs(),
            description: `Payment adjustment (-${paidDelta.abs().toFixed(2)}) on ${existing.invoiceNumber}: ${input.revisionReason}`,
            createdById: actor.userId,
          });
        }
      }

      if (preparedItems) {
        await tx.salesInvoiceItem.deleteMany({ where: { invoiceId: existing.id } });
      }

      const nextRevision = existing.revisionNumber + 1;
      const updated = await tx.salesInvoice.update({
        where: { id: existing.id },
        data: {
          subtotal: newSubtotal.toFixed(2),
          discountPercent: newDiscountPct.toFixed(2),
          discountAmount: newDiscountAmt.toFixed(2),
          taxAmount: newTaxAmt.toFixed(2),
          totalAmount: newTotal.toFixed(2),
          paidAmount: newPaid.toFixed(2),
          outstandingAmount: outstanding.toFixed(2),
          creditAmount: creditAmount.toFixed(2),
          status,
          dueDate,
          ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          revisionNumber: nextRevision,
          lastRevisedById: actor.userId,
          lastRevisedAt: new Date(),
          ...(preparedItems ? { items: { create: preparedItems } } : {}),
        },
        include: {
          dealer: { select: { id: true, dealerCode: true, businessName: true } },
          items: { include: { item: { include: { uom: true } } } },
          allocations: { include: { payment: true } },
          revisions: { orderBy: { revisionNumber: 'desc' }, take: 25 },
        },
      });

      const afterSnapshot = {
        subtotal: updated.subtotal.toString(),
        discountPercent: updated.discountPercent.toString(),
        discountAmount: updated.discountAmount.toString(),
        taxAmount: updated.taxAmount.toString(),
        totalAmount: updated.totalAmount.toString(),
        paidAmount: updated.paidAmount.toString(),
        outstandingAmount: updated.outstandingAmount.toString(),
        creditAmount: updated.creditAmount.toString(),
        status: updated.status,
        dueDate: updated.dueDate.toISOString(),
        paymentTerms: updated.paymentTerms,
        notes: updated.notes,
        isFinalized: updated.isFinalized,
        revisionNumber: updated.revisionNumber,
      };

      const actorUser = await tx.user.findUnique({ where: { id: actor.userId }, select: { fullName: true } });

      await tx.salesInvoiceRevision.create({
        data: {
          invoiceId: existing.id,
          revisionNumber: nextRevision,
          reason: input.revisionReason,
          beforeSnapshot,
          afterSnapshot,
          revisedById: actor.userId,
          revisedByName: actorUser?.fullName || actor.email,
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'INVOICE_REVISED',
          entityType: 'SalesInvoice',
          entityId: existing.id,
          referenceNo: existing.invoiceNumber,
          beforeValue: beforeSnapshot,
          afterValue: { ...afterSnapshot, revisionReason: input.revisionReason },
        },
        tx,
      );

      return updated;
    });
  }

  async finalizeInvoice(invoiceId: string, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.salesInvoice.findUnique({ where: { id: invoiceId } });
      if (!existing) throw new NotFoundException('Sales invoice not found.');
      if (existing.status === InvoiceStatus.VOID) {
        throw new BadRequestException('Cannot finalize a voided invoice.');
      }
      if (existing.isFinalized) {
        return existing;
      }

      const updated = await tx.salesInvoice.update({
        where: { id: invoiceId },
        data: {
          isFinalized: true,
          finalizedById: actor.userId,
          finalizedAt: new Date(),
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'INVOICE_FINALIZED',
          entityType: 'SalesInvoice',
          entityId: existing.id,
          referenceNo: existing.invoiceNumber,
          afterValue: { isFinalized: true, totalAmount: existing.totalAmount.toString() },
        },
        tx,
      );

      return updated;
    });
  }

  async voidInvoice(invoiceId: string, reason: string, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.salesInvoice.findUnique({ where: { id: invoiceId } });
      if (!existing) throw new NotFoundException('Sales invoice not found.');
      if (existing.status === InvoiceStatus.VOID) {
        throw new BadRequestException('Invoice is already cancelled/voided.');
      }
      if (new Decimal(existing.paidAmount.toString()).gt(0)) {
        throw new BadRequestException(
          'Cannot void an invoice with recorded payments. Reverse the payments first to preserve accounting integrity.',
        );
      }

      const oldOutstanding = new Decimal(existing.outstandingAmount.toString());
      const updated = await tx.salesInvoice.update({
        where: { id: invoiceId },
        data: {
          status: InvoiceStatus.VOID,
          outstandingAmount: '0.00',
          creditAmount: '0.00',
          notes: `${existing.notes ? `${existing.notes}\n` : ''}VOIDED: ${reason}`,
        },
      });

      if (oldOutstanding.gt(0)) {
        await this.dealerLedger.postEntry(tx, {
          dealerId: existing.dealerId,
          entryType: LedgerEntryType.CREDIT_ADJUSTMENT,
          referenceType: 'SalesInvoice',
          referenceId: existing.id,
          referenceNumber: existing.invoiceNumber,
          creditAmount: oldOutstanding,
          description: `Invoice ${existing.invoiceNumber} cancelled/voided: ${reason}`,
          createdById: actor.userId,
        });
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'INVOICE_VOIDED',
          entityType: 'SalesInvoice',
          entityId: existing.id,
          referenceNo: existing.invoiceNumber,
          beforeValue: { status: existing.status, outstandingAmount: existing.outstandingAmount.toString() },
          afterValue: { status: InvoiceStatus.VOID, reason },
        },
        tx,
      );

      return updated;
    });
  }

  async getDealerLedger(dealerId: string, query: PaginationQuery, actor: AuthenticatedUser) {
    const resolvedDealerId = dealerId === 'me' ? actor.dealerId || '' : dealerId;
    this.assertDealerScope(resolvedDealerId, actor);

    const dealer = await this.prisma.dealer.findUnique({
      where: { id: resolvedDealerId },
      select: {
        id: true,
        dealerCode: true,
        businessName: true,
        openingBalance: true,
        outstandingBalance: true,
        creditLimit: true,
        paymentTermsDays: true,
      },
    });
    if (!dealer) throw new NotFoundException('Dealer not found.');

    const where: any = { dealerId: resolvedDealerId };
    if (query.dateFrom || query.dateTo) {
      where.entryDate = {};
      if (query.dateFrom) where.entryDate.gte = new Date(query.dateFrom);
      if (query.dateTo) where.entryDate.lte = new Date(query.dateTo);
    }

    const skip = (query.page - 1) * query.limit;
    const [entries, total] = await Promise.all([
      this.prisma.dealerLedgerEntry.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      }),
      this.prisma.dealerLedgerEntry.count({ where }),
    ]);

    return {
      dealer,
      data: entries,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async listPayments(
    query: PaginationQuery & { dealerId?: string; status?: string },
    actor: AuthenticatedUser,
  ) {
    const where: any = {};
    if (this.isDealerOnly(actor)) {
      where.dealerId = actor.dealerId;
    } else if (query.dealerId) {
      where.dealerId = query.dealerId;
    }
    if (query.status) where.verificationStatus = query.status;
    if (query.search) {
      where.OR = [
        { paymentNumber: { contains: query.search, mode: 'insensitive' } },
        { receiptNumber: { contains: query.search, mode: 'insensitive' } },
        { transactionRef: { contains: query.search, mode: 'insensitive' } },
        { dealer: { businessName: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      where.paymentDate = {};
      if (query.dateFrom) where.paymentDate.gte = new Date(query.dateFrom);
      if (query.dateTo) where.paymentDate.lte = new Date(query.dateTo);
    }

    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.payment.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { paymentDate: 'desc' },
        include: {
          dealer: { select: { id: true, dealerCode: true, businessName: true } },
          allocations: {
            include: { invoice: { select: { id: true, invoiceNumber: true } } },
          },
        },
      }),
      this.prisma.payment.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  /**
   * Records a dealer payment with optional multi-invoice allocations or advance unallocated balance.
   * Atomically updates invoice balances, appends DealerLedger CREDIT entry, and notifies dealer/admin.
   */
  async recordPayment(input: any, actor: AuthenticatedUser) {
    const amount = new Decimal(input.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (amount.lessThanOrEqualTo(0)) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }

    const allocations: Array<{ invoiceId: string; allocatedAmount: string }> = input.allocations ?? [];
    const totalAllocated = allocations.reduce(
      (acc, a) => acc.plus(new Decimal(a.allocatedAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)),
      new Decimal(0),
    );
    if (totalAllocated.greaterThan(amount)) {
      throw new BadRequestException(
        `Total allocated amount (${totalAllocated.toFixed(2)}) exceeds payment amount (${amount.toFixed(2)}).`,
      );
    }

    const unallocated = amount.minus(totalAllocated).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const dealer = await this.prisma.dealer.findUnique({ where: { id: input.dealerId } });
    if (!dealer) throw new NotFoundException('Dealer not found.');

    const result = await this.prisma.runInTransaction(async (tx) => {
      const paymentNumber = await this.sequenceService.next('PAYMENT', tx);
      const receiptNumber = await this.sequenceService.next('RECEIPT', tx);

      const payment = await tx.payment.create({
        data: {
          paymentNumber,
          receiptNumber,
          dealerId: dealer.id,
          paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
          amount: amount.toFixed(2),
          unallocatedAmount: unallocated.toFixed(2),
          paymentMode: input.paymentMode,
          transactionRef: input.transactionRef ?? null,
          verificationStatus: PaymentVerificationStatus.VERIFIED,
          verifiedById: actor.userId,
          verifiedAt: new Date(),
          recordedById: actor.userId,
          notes: input.notes ?? null,
        },
      });

      for (const alloc of allocations) {
        const allocAmt = new Decimal(alloc.allocatedAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
        if (allocAmt.lessThanOrEqualTo(0)) {
          throw new BadRequestException('Allocation amount must be positive.');
        }

        const inv = await tx.salesInvoice.findUnique({ where: { id: alloc.invoiceId } });
        if (!inv || inv.dealerId !== dealer.id) {
          throw new BadRequestException('Allocated invoice does not belong to this dealer.');
        }
        if (inv.status === InvoiceStatus.VOID) {
          throw new BadRequestException(`Cannot allocate payment to void invoice ${inv.invoiceNumber}.`);
        }

        const currentOut = new Decimal(inv.outstandingAmount.toString());
        if (allocAmt.greaterThan(currentOut)) {
          throw new BadRequestException(
            `Allocation (${allocAmt.toFixed(2)}) exceeds outstanding balance (${currentOut.toFixed(2)}) on invoice ${inv.invoiceNumber}.`,
          );
        }

        await tx.paymentAllocation.create({
          data: {
            paymentId: payment.id,
            invoiceId: inv.id,
            allocatedAmount: allocAmt.toFixed(2),
          },
        });

        const nextPaid = new Decimal(inv.paidAmount.toString()).plus(allocAmt).toDecimalPlaces(2);
        const nextOut = currentOut.minus(allocAmt).toDecimalPlaces(2);
        const nextStatus = nextOut.isZero() ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: nextPaid.toFixed(2),
            outstandingAmount: nextOut.toFixed(2),
            creditAmount: nextOut.toFixed(2),
            status: nextStatus,
          },
        });
      }

      const ledgerPost = await this.dealerLedger.postEntry(tx, {
        dealerId: dealer.id,
        entryType: LedgerEntryType.PAYMENT,
        entryDate: payment.paymentDate,
        referenceType: 'Payment',
        referenceId: payment.id,
        referenceNumber: receiptNumber,
        creditAmount: amount,
        description: `Payment received via ${payment.paymentMode}${payment.transactionRef ? ` (Ref: ${payment.transactionRef})` : ''} — Receipt ${receiptNumber}`,
        createdById: actor.userId,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PAYMENT_RECORDED',
          entityType: 'Payment',
          entityId: payment.id,
          referenceNo: receiptNumber,
          afterValue: {
            dealerId: dealer.id,
            amount: amount.toFixed(2),
            paymentMode: payment.paymentMode,
            allocationsCount: allocations.length,
            dealerBalanceAfter: ledgerPost.runningBalance.toFixed(2),
          },
        },
        tx,
      );

      return {
        payment,
        dealerOutstandingAfter: ledgerPost.runningBalance.toFixed(2),
      };
    });

    if (dealer.userId) {
      await this.notifications.notify({
        userIds: [dealer.userId],
        roleCodes: [ROLES.SUPER_ADMIN],
        category: 'PAYMENT',
        title: `Payment Recorded: ₹${amount.toFixed(2)}`,
        message: `Receipt ${result.payment.receiptNumber} recorded for ${dealer.businessName}. Updated outstanding balance: ₹${result.dealerOutstandingAfter}.`,
        entityType: 'Payment',
        entityId: result.payment.id,
      });
    }
    this.realtime.emitToDealer(dealer.id, 'payment.recorded', {
      paymentId: result.payment.id,
      receiptNumber: result.payment.receiptNumber,
      outstandingBalance: result.dealerOutstandingAfter,
    });
    this.realtime.emitToRoles(
      [ROLES.SUPER_ADMIN, ROLES.ACCOUNTANT],
      'dashboard.refresh',
      { reason: 'PAYMENT_RECORDED' },
    );

    return result;
  }

  /**
   * Allows a dealer to declare a full or partial payment against one of their open invoices.
   * Creates a PENDING payment submission for Owner / Accountant verification without prematurely
   * crediting the ledger. If paying partially, the dealer MUST state a partial payment reason.
   */
  async dealerSubmitPayment(
    input: {
      invoiceId: string;
      paymentType: 'FULL' | 'PARTIAL';
      amount: string;
      paymentMode: any;
      transactionRef?: string | null;
      partialPaymentReason?: string | null;
      expectedBalanceDate?: string | null;
      notes?: string | null;
    },
    actor: AuthenticatedUser,
  ) {
    if (!actor.dealerId) {
      throw new ForbiddenException('Only dealer accounts can submit dealer payments.');
    }

    const amount = new Decimal(input.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (amount.lessThanOrEqualTo(0)) {
      throw new BadRequestException('Payment amount must be greater than zero.');
    }

    const invoice = await this.prisma.salesInvoice.findUnique({
      where: { id: input.invoiceId },
      include: { dealer: true },
    });
    if (!invoice || invoice.dealerId !== actor.dealerId) {
      throw new NotFoundException('Invoice not found for your account.');
    }
    if (invoice.status === InvoiceStatus.VOID) {
      throw new BadRequestException(`Invoice ${invoice.invoiceNumber} is void.`);
    }

    const currentOutstanding = new Decimal(invoice.outstandingAmount.toString()).toDecimalPlaces(2);
    if (currentOutstanding.lessThanOrEqualTo(0)) {
      throw new BadRequestException(`Invoice ${invoice.invoiceNumber} is already fully paid.`);
    }
    if (amount.greaterThan(currentOutstanding)) {
      throw new BadRequestException(
        `Amount (₹${amount.toFixed(2)}) exceeds outstanding balance (₹${currentOutstanding.toFixed(2)}) on ${invoice.invoiceNumber}.`,
      );
    }

    const isPartial = input.paymentType === 'PARTIAL' || amount.lessThan(currentOutstanding);
    const partialReason = (input.partialPaymentReason || '').trim();
    if (isPartial && partialReason.length < 5) {
      throw new BadRequestException(
        'Because this is a partial payment, please state your partial payment reason / balance commitment (at least 5 characters).',
      );
    }

    const remainingAfter = currentOutstanding.minus(amount).toDecimalPlaces(2);
    const expectedDate = (input.expectedBalanceDate || '').trim();
    const extraNotes = (input.notes || '').trim();

    const structuredNotes = isPartial
      ? `[PARTIAL PAYMENT | Paying ₹${amount.toFixed(2)} of ₹${currentOutstanding.toFixed(2)} | Balance Remaining: ₹${remainingAfter.toFixed(2)}${expectedDate ? ` | Expected Balance Date: ${expectedDate}` : ''}] Statement: ${partialReason}${extraNotes ? ` | Remarks: ${extraNotes}` : ''}`
      : `[FULL PAYMENT | ₹${amount.toFixed(2)} against ${invoice.invoiceNumber}]${extraNotes ? ` Remarks: ${extraNotes}` : ''}`;

    const payment = await this.prisma.runInTransaction(async (tx) => {
      const paymentNumber = await this.sequenceService.next('PAYMENT', tx);
      const receiptNumber = await this.sequenceService.next('RECEIPT', tx);

      const created = await tx.payment.create({
        data: {
          paymentNumber,
          receiptNumber,
          dealerId: invoice.dealerId,
          paymentDate: new Date(),
          amount: amount.toFixed(2),
          unallocatedAmount: '0.00',
          paymentMode: input.paymentMode,
          transactionRef: input.transactionRef?.trim() || null,
          verificationStatus: PaymentVerificationStatus.PENDING,
          recordedById: actor.userId,
          notes: structuredNotes,
          allocations: {
            create: {
              invoiceId: invoice.id,
              allocatedAmount: amount.toFixed(2),
            },
          },
        },
        include: {
          dealer: { select: { id: true, dealerCode: true, businessName: true } },
          allocations: { include: { invoice: { select: { id: true, invoiceNumber: true } } } },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'DEALER_PAYMENT_SUBMITTED',
          entityType: 'Payment',
          entityId: created.id,
          referenceNo: receiptNumber,
          afterValue: {
            invoiceNumber: invoice.invoiceNumber,
            paymentType: isPartial ? 'PARTIAL' : 'FULL',
            amount: amount.toFixed(2),
            remainingAfter: remainingAfter.toFixed(2),
            paymentMode: input.paymentMode,
            transactionRef: created.transactionRef,
            partialReason: isPartial ? partialReason : null,
            expectedBalanceDate: expectedDate || null,
          },
        },
        tx,
      );

      return created;
    });

    await this.notifications.notify({
      roleCodes: [ROLES.SUPER_ADMIN, ROLES.ACCOUNTANT],
      category: 'PAYMENT',
      title: isPartial
        ? `Partial Payment Submitted (Verify): ₹${amount.toFixed(2)} — ${invoice.invoiceNumber}`
        : `Full Payment Submitted (Verify): ₹${amount.toFixed(2)} — ${invoice.invoiceNumber}`,
      message: isPartial
        ? `${invoice.dealer.businessName} submitted a PARTIAL payment of ₹${amount.toFixed(2)} via ${input.paymentMode}${payment.transactionRef ? ` (Ref: ${payment.transactionRef})` : ''} against ${invoice.invoiceNumber} (Remaining: ₹${remainingAfter.toFixed(2)}). Dealer statement: "${partialReason}"${expectedDate ? ` (Expected balance date: ${expectedDate})` : ''}.`
        : `${invoice.dealer.businessName} submitted FULL payment of ₹${amount.toFixed(2)} via ${input.paymentMode}${payment.transactionRef ? ` (Ref: ${payment.transactionRef})` : ''} against ${invoice.invoiceNumber}. Please verify in Finance → Payments.`,
      entityType: 'Payment',
      entityId: payment.id,
    });

    this.realtime.emitToRoles(
      [ROLES.SUPER_ADMIN, ROLES.ACCOUNTANT],
      'payment.submitted',
      {
        paymentId: payment.id,
        invoiceNumber: invoice.invoiceNumber,
        isPartial,
        amount: amount.toFixed(2),
      },
    );

    return {
      payment,
      isPartial,
      remainingAfter: remainingAfter.toFixed(2),
    };
  }

  /**
   * Owner / Accountant verifies (credits ledger & updates invoice) or rejects a PENDING dealer payment submission.
   */
  async verifyDealerPayment(
    paymentId: string,
    input: { action: 'VERIFY' | 'REJECT'; reason?: string | null },
    actor: AuthenticatedUser,
  ) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: {
        dealer: true,
        allocations: { include: { invoice: true } },
      },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.verificationStatus !== PaymentVerificationStatus.PENDING) {
      throw new BadRequestException(`Only PENDING payments can be verified or rejected (current: ${payment.verificationStatus}).`);
    }

    if (input.action === 'REJECT') {
      const reason = (input.reason || '').trim();
      if (reason.length < 3) {
        throw new BadRequestException('Please provide a reason when rejecting a payment submission.');
      }

      const rejected = await this.prisma.runInTransaction(async (tx) => {
        const updated = await tx.payment.update({
          where: { id: paymentId },
          data: {
            verificationStatus: PaymentVerificationStatus.REVERSED,
            reversedById: actor.userId,
            reversedAt: new Date(),
            reversalReason: `REJECTED: ${reason}`,
          },
        });

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorEmail: actor.email,
            action: 'PAYMENT_SUBMISSION_REJECTED',
            entityType: 'Payment',
            entityId: paymentId,
            referenceNo: payment.receiptNumber,
            afterValue: { reason },
          },
          tx,
        );

        return updated;
      });

      if (payment.dealer.userId) {
        await this.notifications.notify({
          userIds: [payment.dealer.userId],
          category: 'PAYMENT',
          title: `Payment Submission Rejected: ${payment.receiptNumber}`,
          message: `Your payment submission of ₹${new Decimal(payment.amount.toString()).toFixed(2)} was rejected. Reason: ${reason}. Please review and resubmit in My Invoices.`,
          entityType: 'Payment',
          entityId: payment.id,
        });
      }

      return { payment: rejected, status: 'REJECTED' };
    }

    // VERIFY: apply allocations to invoices and post Dealer Ledger CREDIT atomically
    const amount = new Decimal(payment.amount.toString()).toDecimalPlaces(2);

    const verifiedResult = await this.prisma.runInTransaction(async (tx) => {
      for (const alloc of payment.allocations) {
        const inv = await tx.salesInvoice.findUniqueOrThrow({ where: { id: alloc.invoiceId } });
        if (inv.status === InvoiceStatus.VOID) {
          throw new BadRequestException(`Cannot verify payment against void invoice ${inv.invoiceNumber}.`);
        }
        const allocAmt = new Decimal(alloc.allocatedAmount.toString()).toDecimalPlaces(2);
        const currentOut = new Decimal(inv.outstandingAmount.toString()).toDecimalPlaces(2);
        if (allocAmt.greaterThan(currentOut)) {
          throw new BadRequestException(
            `Allocated amount (₹${allocAmt.toFixed(2)}) exceeds current outstanding balance (₹${currentOut.toFixed(2)}) on ${inv.invoiceNumber}.`,
          );
        }

        const nextPaid = new Decimal(inv.paidAmount.toString()).plus(allocAmt).toDecimalPlaces(2);
        const nextOut = currentOut.minus(allocAmt).toDecimalPlaces(2);
        const nextStatus = nextOut.isZero() ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: nextPaid.toFixed(2),
            outstandingAmount: nextOut.toFixed(2),
            creditAmount: nextOut.toFixed(2),
            status: nextStatus,
          },
        });
      }

      const updatedPayment = await tx.payment.update({
        where: { id: paymentId },
        data: {
          verificationStatus: PaymentVerificationStatus.VERIFIED,
          verifiedById: actor.userId,
          verifiedAt: new Date(),
        },
      });

      const ledgerPost = await this.dealerLedger.postEntry(tx, {
        dealerId: payment.dealerId,
        entryType: LedgerEntryType.PAYMENT,
        entryDate: payment.paymentDate,
        referenceType: 'Payment',
        referenceId: payment.id,
        referenceNumber: payment.receiptNumber,
        creditAmount: amount,
        description: `Verified dealer payment via ${payment.paymentMode}${payment.transactionRef ? ` (Ref: ${payment.transactionRef})` : ''} — Receipt ${payment.receiptNumber}`,
        createdById: actor.userId,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PAYMENT_VERIFIED',
          entityType: 'Payment',
          entityId: payment.id,
          referenceNo: payment.receiptNumber,
          afterValue: {
            dealerId: payment.dealerId,
            amount: amount.toFixed(2),
            dealerBalanceAfter: ledgerPost.runningBalance.toFixed(2),
          },
        },
        tx,
      );

      return {
        payment: updatedPayment,
        dealerOutstandingAfter: ledgerPost.runningBalance.toFixed(2),
      };
    });

    if (payment.dealer.userId) {
      await this.notifications.notify({
        userIds: [payment.dealer.userId],
        category: 'PAYMENT',
        title: `Payment Verified: ₹${amount.toFixed(2)} — Receipt ${payment.receiptNumber}`,
        message: `Your payment of ₹${amount.toFixed(2)} has been verified. Receipt ${payment.receiptNumber} is now ready to download. Updated account balance: ₹${verifiedResult.dealerOutstandingAfter}.`,
        entityType: 'Payment',
        entityId: payment.id,
      });
    }
    this.realtime.emitToDealer(payment.dealerId, 'payment.verified', {
      paymentId: payment.id,
      receiptNumber: payment.receiptNumber,
      outstandingBalance: verifiedResult.dealerOutstandingAfter,
    });
    this.realtime.emitToRoles(
      [ROLES.SUPER_ADMIN, ROLES.ACCOUNTANT],
      'dashboard.refresh',
      { reason: 'PAYMENT_VERIFIED' },
    );

    return verifiedResult;
  }

  /**
   * Reverses a historical payment without deleting or modifying original ledger entries.
   */
  async reversePayment(paymentId: string, reason: string, actor: AuthenticatedUser) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      include: { allocations: { include: { invoice: true } } },
    });
    if (!payment) throw new NotFoundException('Payment not found.');
    if (payment.verificationStatus === PaymentVerificationStatus.PENDING) {
      throw new BadRequestException('Pending payment submissions should be rejected rather than reversed.');
    }
    if (payment.verificationStatus === PaymentVerificationStatus.REVERSED) {
      throw new BadRequestException('Payment has already been reversed.');
    }

    return this.prisma.runInTransaction(async (tx) => {
      await tx.payment.update({
        where: { id: paymentId },
        data: {
          verificationStatus: PaymentVerificationStatus.REVERSED,
          reversedById: actor.userId,
          reversedAt: new Date(),
          reversalReason: reason,
        },
      });

      for (const alloc of payment.allocations) {
        const inv = alloc.invoice;
        const allocAmt = new Decimal(alloc.allocatedAmount.toString());
        const nextPaid = Decimal.max(new Decimal(inv.paidAmount.toString()).minus(allocAmt), 0);
        const nextOut = new Decimal(inv.totalAmount.toString()).minus(nextPaid);
        const nextStatus = nextPaid.isZero()
          ? InvoiceStatus.ISSUED
          : InvoiceStatus.PARTIALLY_PAID;

        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: nextPaid.toFixed(2),
            outstandingAmount: nextOut.toFixed(2),
            creditAmount: nextOut.toFixed(2),
            status: nextStatus,
          },
        });
      }

      const ledgerPost = await this.dealerLedger.postEntry(tx, {
        dealerId: payment.dealerId,
        entryType: LedgerEntryType.PAYMENT_REVERSAL,
        referenceType: 'Payment',
        referenceId: payment.id,
        referenceNumber: payment.receiptNumber,
        debitAmount: payment.amount.toString(),
        description: `Reversal of Payment ${payment.paymentNumber} (${payment.receiptNumber}): ${reason}`,
        createdById: actor.userId,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PAYMENT_REVERSED',
          entityType: 'Payment',
          entityId: paymentId,
          referenceNo: payment.receiptNumber,
          afterValue: { reason, dealerBalanceAfter: ledgerPost.runningBalance.toFixed(2) },
        },
        tx,
      );

      return {
        paymentId,
        status: PaymentVerificationStatus.REVERSED,
        dealerOutstandingAfter: ledgerPost.runningBalance.toFixed(2),
      };
    });
  }

  async createCreditNote(input: any, actor: AuthenticatedUser) {
    const amount = new Decimal(input.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    if (amount.lessThanOrEqualTo(0)) {
      throw new BadRequestException('Credit note amount must be positive.');
    }

    return this.prisma.runInTransaction(async (tx) => {
      const creditNoteNumber = await this.sequenceService.next('CREDIT_NOTE', tx);
      const cn = await tx.creditNote.create({
        data: {
          creditNoteNumber,
          dealerId: input.dealerId,
          invoiceId: input.invoiceId ?? null,
          amount: amount.toFixed(2),
          reason: input.reason,
          issuedById: actor.userId,
        },
      });

      if (input.invoiceId) {
        const inv = await tx.salesInvoice.findUniqueOrThrow({ where: { id: input.invoiceId } });
        const nextOut = Decimal.max(new Decimal(inv.outstandingAmount.toString()).minus(amount), 0);
        const nextPaid = new Decimal(inv.totalAmount.toString()).minus(nextOut);
        await tx.salesInvoice.update({
          where: { id: inv.id },
          data: {
            paidAmount: nextPaid.toFixed(2),
            outstandingAmount: nextOut.toFixed(2),
            creditAmount: nextOut.toFixed(2),
            status: nextOut.isZero() ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID,
          },
        });
      }

      await this.dealerLedger.postEntry(tx, {
        dealerId: input.dealerId,
        entryType: LedgerEntryType.CREDIT_NOTE,
        referenceType: 'CreditNote',
        referenceId: cn.id,
        referenceNumber: creditNoteNumber,
        creditAmount: amount,
        description: `Credit Note ${creditNoteNumber}: ${input.reason}`,
        createdById: actor.userId,
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'CREDIT_NOTE_ISSUED',
          entityType: 'CreditNote',
          entityId: cn.id,
          referenceNo: creditNoteNumber,
          afterValue: { amount: amount.toFixed(2), reason: input.reason },
        },
        tx,
      );

      return cn;
    });
  }

  listExpenseCategories() {
    return this.prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async listExpenses(query: PaginationQuery & { categoryId?: string }) {
    const where: any = {};
    if (query.categoryId) where.categoryId = query.categoryId;
    if (query.search) {
      where.OR = [
        { expenseNumber: { contains: query.search, mode: 'insensitive' } },
        { vendorName: { contains: query.search, mode: 'insensitive' } },
        { description: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.dateFrom || query.dateTo) {
      where.expenseDate = {};
      if (query.dateFrom) where.expenseDate.gte = new Date(query.dateFrom);
      if (query.dateTo) where.expenseDate.lte = new Date(query.dateTo);
    }

    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.expense.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { expenseDate: 'desc' },
        include: { category: { select: { id: true, name: true } } },
      }),
      this.prisma.expense.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async createExpense(input: any, actor: AuthenticatedUser) {
    const amount = new Decimal(input.amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return this.prisma.runInTransaction(async (tx) => {
      const expenseNumber = await this.sequenceService.next('EXPENSE', tx);
      const exp = await tx.expense.create({
        data: {
          expenseNumber,
          categoryId: input.categoryId,
          expenseDate: new Date(input.expenseDate),
          amount: amount.toFixed(2),
          paymentMode: input.paymentMode,
          vendorName: input.vendorName ?? null,
          referenceNo: input.referenceNo ?? null,
          description: input.description,
          recordedById: actor.userId,
          approvedById: actor.userId,
        },
        include: { category: true },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'EXPENSE_RECORDED',
          entityType: 'Expense',
          entityId: exp.id,
          referenceNo: expenseNumber,
          afterValue: { amount: amount.toFixed(2), category: exp.category.name },
        },
        tx,
      );

      return exp;
    });
  }

  async getFinanceSummary(dateFrom?: string, dateTo?: string) {
    const invDateFilter: any = {};
    const payDateFilter: any = {};
    const expDateFilter: any = {};
    if (dateFrom) {
      invDateFilter.gte = new Date(dateFrom);
      payDateFilter.gte = new Date(dateFrom);
      expDateFilter.gte = new Date(dateFrom);
    }
    if (dateTo) {
      invDateFilter.lte = new Date(dateTo);
      payDateFilter.lte = new Date(dateTo);
      expDateFilter.lte = new Date(dateTo);
    }

    const [salesAgg, cashAgg, expAgg, dealerOutAgg, overdueAgg, invoiceItems, topDebtors] =
      await Promise.all([
        this.prisma.salesInvoice.aggregate({
          where: {
            status: { not: 'VOID' },
            ...(dateFrom || dateTo ? { invoiceDate: invDateFilter } : {}),
          },
          _sum: { totalAmount: true, subtotal: true, taxAmount: true },
          _count: true,
        }),
        this.prisma.payment.aggregate({
          where: {
            verificationStatus: { not: 'REVERSED' },
            ...(dateFrom || dateTo ? { paymentDate: payDateFilter } : {}),
          },
          _sum: { amount: true },
          _count: true,
        }),
        this.prisma.expense.aggregate({
          where: dateFrom || dateTo ? { expenseDate: expDateFilter } : {},
          _sum: { amount: true },
          _count: true,
        }),
        this.prisma.dealer.aggregate({
          where: { outstandingBalance: { gt: 0 } },
          _sum: { outstandingBalance: true },
        }),
        this.prisma.salesInvoice.aggregate({
          where: {
            status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
            dueDate: { lt: new Date() },
          },
          _sum: { outstandingAmount: true },
          _count: true,
        }),
        this.prisma.salesInvoiceItem.findMany({
          where: {
            invoice: {
              status: { not: 'VOID' },
              ...(dateFrom || dateTo ? { invoiceDate: invDateFilter } : {}),
            },
          },
          select: { quantity: true, unitCost: true },
        }),
        this.prisma.dealer.findMany({
          where: { outstandingBalance: { gt: 0 } },
          orderBy: { outstandingBalance: 'desc' },
          take: 10,
          select: { id: true, dealerCode: true, businessName: true, outstandingBalance: true, creditLimit: true },
        }),
      ]);

    const totalSalesRevenue = new Decimal(salesAgg._sum.totalAmount?.toString() ?? '0');
    const netSalesExTax = new Decimal(salesAgg._sum.subtotal?.toString() ?? '0');
    const cashReceived = new Decimal(cashAgg._sum.amount?.toString() ?? '0');
    const operatingExpenses = new Decimal(expAgg._sum.amount?.toString() ?? '0');
    const pendingReceivables = new Decimal(dealerOutAgg._sum.outstandingBalance?.toString() ?? '0');
    const overdueReceivables = new Decimal(overdueAgg._sum.outstandingAmount?.toString() ?? '0');

    let missingCogsCount = 0;
    const cogs = invoiceItems.reduce((acc, item) => {
      const uc = new Decimal(item.unitCost.toString());
      if (uc.isZero()) missingCogsCount++;
      return acc.plus(new Decimal(item.quantity.toString()).times(uc));
    }, new Decimal(0)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const grossProfit = netSalesExTax.minus(cogs).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const netProfit = grossProfit.minus(operatingExpenses).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const hasCompleteCostData = missingCogsCount === 0 && expAgg._count > 0;

    return {
      totalSalesRevenue: { value: totalSalesRevenue.toFixed(2), basis: 'ACTUAL_BILLED' },
      cashReceived: { value: cashReceived.toFixed(2), basis: 'ACTUAL_COLLECTED' },
      pendingReceivables: { value: pendingReceivables.toFixed(2), basis: 'ACTUAL_LEDGER' },
      overdueReceivables: {
        value: overdueReceivables.toFixed(2),
        overdueInvoiceCount: overdueAgg._count,
      },
      costOfGoodsSold: {
        value: cogs.toFixed(2),
        isComplete: missingCogsCount === 0,
        missingCostLines: missingCogsCount,
      },
      operatingExpenses: {
        value: operatingExpenses.toFixed(2),
        recordedExpenseCount: expAgg._count,
      },
      estimatedGrossProfit: {
        value: grossProfit.toFixed(2),
        status: missingCogsCount === 0 ? 'ESTIMATED' : 'INCOMPLETE_COST_DATA',
      },
      estimatedNetProfit: {
        value: hasCompleteCostData ? netProfit.toFixed(2) : null,
        projectedValue: netProfit.toFixed(2),
        status: hasCompleteCostData ? 'ESTIMATED' : 'INCOMPLETE_EXPENSE_OR_COST_DATA',
        note: hasCompleteCostData
          ? 'Calculated from invoiced net sales minus COGS and recorded operating expenses.'
          : 'Incomplete cost or operating expense records; net profit is provisional only.',
      },
      topDealerOutstanding: topDebtors,
    };
  }
}
