import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InventoryTransactionType, InvoiceStatus, ItemType, PurchaseOrderStatus } from '@prisma/client';
import Decimal from 'decimal.js';
import { PaginationQuery, ROLES } from '@erp/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/services/sequence.service';
import { AuditService } from '../../common/services/audit.service';
import { InventoryLedgerService } from '../inventory/inventory-ledger.service';
import { AuthenticatedUser } from '../../common/types/auth-user.type';

const PO_ACCEPTANCE_ALLOWED_ROLES: string[] = [
  ROLES.SUPER_ADMIN,
  ROLES.ADMIN_MANAGER,
  ROLES.ACCOUNTANT,
  ROLES.INVENTORY_MANAGER,
];

@Injectable()
export class PurchasingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
    private readonly inventoryLedger: InventoryLedgerService,
  ) {}

  private async getActorDisplay(tx: any, actor: AuthenticatedUser) {
    const u = await tx.user.findUnique({ where: { id: actor.userId }, select: { fullName: true } });
    return {
      name: u?.fullName || actor.email,
      role: actor.roles[0] || 'USER',
    };
  }

  // ==========================================================================
  // SUPPLIERS
  // ==========================================================================

  async listSuppliers(query: PaginationQuery) {
    const where: any = {};
    if (query.search) {
      where.OR = [
        { supplierCode: { contains: query.search, mode: 'insensitive' } },
        { name: { contains: query.search, mode: 'insensitive' } },
        { mobile: { contains: query.search, mode: 'insensitive' } },
        { supplyCategories: { has: query.search } },
      ];
    }
    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.supplier.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { name: 'asc' },
        include: { _count: { select: { purchaseOrders: true, supplierInvoices: true } } },
      }),
      this.prisma.supplier.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async createSupplier(input: any, actor: AuthenticatedUser) {
    const categories: string[] = Array.isArray(input.supplyCategories)
      ? Array.from(new Set((input.supplyCategories as unknown[]).map((c) => String(c).trim()).filter(Boolean)))
      : [];

    return this.prisma.runInTransaction(async (tx) => {
      const supplierCode = await this.sequenceService.next('SUPPLIER', tx, { useFiscalYear: false });
      const supplier = await tx.supplier.create({
        data: {
          supplierCode,
          name: input.name,
          contactPerson: input.contactPerson ?? null,
          mobile: input.mobile,
          email: input.email || null,
          address: input.address ?? null,
          gstin: input.gstin ?? null,
          supplyCategories: categories,
          paymentTermsDays: input.paymentTermsDays ?? 30,
          createdById: actor.userId,
        },
      });
      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'SUPPLIER_CREATED',
          entityType: 'Supplier',
          entityId: supplier.id,
          referenceNo: supplierCode,
          afterValue: { name: supplier.name, supplyCategories: categories },
        },
        tx,
      );
      return supplier;
    });
  }

  async updateSupplier(id: string, input: any, actor: AuthenticatedUser) {
    const existing = await this.prisma.supplier.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Supplier not found.');

    const categories =
      input.supplyCategories !== undefined
        ? Array.from(new Set((input.supplyCategories as string[]).map((c) => c.trim()).filter(Boolean)))
        : undefined;

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.supplier.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
          ...(input.mobile !== undefined ? { mobile: input.mobile } : {}),
          ...(input.email !== undefined ? { email: input.email || null } : {}),
          ...(input.address !== undefined ? { address: input.address } : {}),
          ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
          ...(categories !== undefined ? { supplyCategories: categories } : {}),
          ...(input.paymentTermsDays !== undefined ? { paymentTermsDays: input.paymentTermsDays } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'SUPPLIER_UPDATED',
          entityType: 'Supplier',
          entityId: id,
          referenceNo: updated.supplierCode,
          beforeValue: { name: existing.name, supplyCategories: existing.supplyCategories, isActive: existing.isActive },
          afterValue: { name: updated.name, supplyCategories: updated.supplyCategories, isActive: updated.isActive },
        },
        tx,
      );
      return updated;
    });
  }

  async deleteSupplier(id: string, actor: AuthenticatedUser) {
    const existing = await this.prisma.supplier.findUnique({
      where: { id },
      include: { _count: { select: { purchaseOrders: true, supplierInvoices: true, supplierPayments: true } } },
    });
    if (!existing) throw new NotFoundException('Supplier not found.');

    const hasHistory =
      existing._count.purchaseOrders > 0 ||
      existing._count.supplierInvoices > 0 ||
      existing._count.supplierPayments > 0;

    return this.prisma.runInTransaction(async (tx) => {
      if (hasHistory) {
        await tx.supplier.update({ where: { id }, data: { isActive: false } });
        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorEmail: actor.email,
            action: 'SUPPLIER_DEACTIVATED',
            entityType: 'Supplier',
            entityId: id,
            referenceNo: existing.supplierCode,
            afterValue: { isActive: false, reason: 'Has linked PO/invoice history' },
          },
          tx,
        );
        return { action: 'DEACTIVATED', message: 'Supplier has purchase history and was deactivated instead of deleted.' };
      }

      await tx.supplier.delete({ where: { id } });
      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'SUPPLIER_DELETED',
          entityType: 'Supplier',
          entityId: id,
          referenceNo: existing.supplierCode,
          beforeValue: { name: existing.name },
        },
        tx,
      );
      return { action: 'DELETED', message: 'Supplier permanently deleted.' };
    });
  }

  // ==========================================================================
  // PURCHASE ORDERS — CRUD, ACCEPTANCE & WAREHOUSE WORKFLOW
  // ==========================================================================

  private async resolvePoLineItems(tx: any, rawItems: any[], actor: AuthenticatedUser) {
    const resolved: any[] = [];
    for (const line of rawItems) {
      if (line.itemId) {
        resolved.push(line);
        continue;
      }
      const name = String(line.materialName || '').trim();
      if (!name) {
        throw new BadRequestException('Raw material name is required.');
      }
      let existing = await tx.item.findFirst({
        where: { name: { equals: name, mode: 'insensitive' }, isActive: true },
        select: { id: true },
      });
      if (!existing) {
        const desiredCode = String(line.uomCode || 'KG').trim().toUpperCase();
        const uom =
          (await tx.unitOfMeasurement.findUnique({ where: { code: desiredCode } })) ||
          (await tx.unitOfMeasurement.findUnique({ where: { code: 'KG' } })) ||
          (await tx.unitOfMeasurement.findFirst());
        if (!uom) {
          throw new BadRequestException('No Unit of Measurement configured.');
        }
        existing = await tx.item.create({
          data: {
            sku: null,
            productCode: null,
            name,
            itemType: ItemType.RAW_MATERIAL,
            uomId: uom.id,
            standardCost: new Decimal(line.unitRate || '0').toFixed(4),
            defaultTaxRate: new Decimal(line.taxRate ?? 0).toFixed(2),
            visibleToDealers: false,
            isActive: true,
            createdById: actor.userId,
          },
          select: { id: true },
        });
      }
      resolved.push({ ...line, itemId: existing.id });
    }
    return resolved;
  }

  private computePoLines(rawItems: any[]) {
    let subtotal = new Decimal(0);
    let taxAmount = new Decimal(0);

    const lines = rawItems.map((i: any) => {
      const qty = new Decimal(i.orderedQuantity);
      const rate = new Decimal(i.unitRate);
      const taxPct = new Decimal(i.taxRate ?? 0);
      if (qty.lte(0)) throw new BadRequestException('Ordered quantity must be positive.');
      if (rate.lt(0)) throw new BadRequestException('Unit rate cannot be negative.');

      const sub = qty.times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const tax = sub.times(taxPct).dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
      const lineTotal = sub.plus(tax);
      subtotal = subtotal.plus(sub);
      taxAmount = taxAmount.plus(tax);
      return {
        itemId: i.itemId,
        orderedQuantity: qty.toFixed(4),
        unitRate: rate.toFixed(4),
        taxRate: taxPct.toFixed(2),
        lineTotal: lineTotal.toFixed(2),
      };
    });

    const totalAmount = subtotal.plus(taxAmount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    return { lines, subtotal, taxAmount, totalAmount };
  }

  async listPurchaseOrders(query: PaginationQuery & { status?: string; supplierId?: string }) {
    const where: any = { deletedAt: null };
    if (query.status) where.status = query.status;
    if (query.supplierId) where.supplierId = query.supplierId;
    if (query.search) {
      where.OR = [
        { poNumber: { contains: query.search, mode: 'insensitive' } },
        { supplier: { name: { contains: query.search, mode: 'insensitive' } } },
      ];
    }
    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.purchaseOrder.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { orderDate: 'desc' },
        include: {
          supplier: {
            select: {
              id: true,
              supplierCode: true,
              name: true,
              mobile: true,
              supplyCategories: true,
              paymentTermsDays: true,
            },
          },
          items: {
            include: {
              item: {
                select: {
                  id: true,
                  sku: true,
                  productCode: true,
                  name: true,
                  uom: { select: { code: true } },
                },
              },
            },
          },
          goodsReceipts: {
            orderBy: { receivedDate: 'desc' },
            include: { location: { select: { id: true, code: true, name: true } } },
          },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
          _count: { select: { goodsReceipts: true, supplierInvoices: true } },
        },
      }),
      this.prisma.purchaseOrder.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async findPurchaseOrder(poId: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: {
        supplier: true,
        items: {
          include: {
            item: { include: { uom: true } },
          },
        },
        goodsReceipts: {
          orderBy: { receivedDate: 'desc' },
          include: {
            location: true,
            items: { include: { item: { include: { uom: true } } } },
          },
        },
        statusHistory: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!po) throw new NotFoundException('Purchase Order not found.');
    return po;
  }

  /**
   * Creates a Purchase Order. Creating a PO NEVER increases inventory.
   * Starts in PENDING_ACCEPTANCE (or DRAFT) so authorized roles must accept before receiving.
   */
  async createPurchaseOrder(input: any, actor: AuthenticatedUser) {
    const initialStatus =
      input.submitForAcceptance === false ? PurchaseOrderStatus.DRAFT : PurchaseOrderStatus.PENDING_ACCEPTANCE;

    return this.prisma.runInTransaction(async (tx) => {
      const resolvedItems = await this.resolvePoLineItems(tx, input.items, actor);
      const { lines, subtotal, taxAmount, totalAmount } = this.computePoLines(resolvedItems);
      const actorDisplay = await this.getActorDisplay(tx, actor);
      const supplier = await tx.supplier.findUnique({ where: { id: input.supplierId } });
      if (!supplier) throw new NotFoundException('Selected supplier not found.');

      const poNumber = await this.sequenceService.next('PO', tx);
      const po = await tx.purchaseOrder.create({
        data: {
          poNumber,
          supplierId: input.supplierId,
          status: initialStatus,
          expectedDate: input.expectedDate ? new Date(input.expectedDate) : null,
          subtotal: subtotal.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          paymentTerms: input.paymentTerms || `Net ${supplier.paymentTermsDays} Days`,
          deliveryDetails: input.deliveryDetails ?? null,
          notes: input.notes ?? null,
          createdById: actor.userId,
          items: { create: lines },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: initialStatus,
              action: 'PURCHASE_ORDER_CREATED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes: input.notes || 'Purchase Order created',
            },
          },
        },
        include: {
          items: { include: { item: { include: { uom: true } } } },
          supplier: true,
          statusHistory: true,
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_CREATED',
          entityType: 'PurchaseOrder',
          entityId: po.id,
          referenceNo: poNumber,
          afterValue: {
            supplierId: input.supplierId,
            status: initialStatus,
            itemCount: lines.length,
            totalAmount: totalAmount.toFixed(2),
          },
        },
        tx,
      );

      return po;
    });
  }

  async updatePurchaseOrder(poId: string, input: any, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.purchaseOrder.findUnique({
        where: { id: poId },
        include: { items: true, _count: { select: { goodsReceipts: true } } },
      });
      if (!existing) throw new NotFoundException('Purchase Order not found.');

      const lockedStatuses: PurchaseOrderStatus[] = [
        PurchaseOrderStatus.RECEIVED,
        PurchaseOrderStatus.UNDER_VERIFICATION,
        PurchaseOrderStatus.COMPLETED,
        PurchaseOrderStatus.CANCELLED,
      ];
      if (lockedStatuses.includes(existing.status) || existing._count.goodsReceipts > 0) {
        throw new BadRequestException(
          `Cannot edit Purchase Order ${existing.poNumber} after materials have been received or status is ${existing.status}.`,
        );
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      let lineUpdateData: any = {};
      if (input.items && input.items.length > 0) {
        const resolvedItems = await this.resolvePoLineItems(tx, input.items, actor);
        const { lines, subtotal, taxAmount, totalAmount } = this.computePoLines(resolvedItems);
        await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: poId } });
        lineUpdateData = {
          subtotal: subtotal.toFixed(2),
          taxAmount: taxAmount.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          items: { create: lines },
        };
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          ...(input.supplierId !== undefined ? { supplierId: input.supplierId } : {}),
          ...(input.expectedDate !== undefined
            ? { expectedDate: input.expectedDate ? new Date(input.expectedDate) : null }
            : {}),
          ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms } : {}),
          ...(input.deliveryDetails !== undefined ? { deliveryDetails: input.deliveryDetails } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
          ...lineUpdateData,
          statusHistory: {
            create: {
              fromStatus: existing.status,
              toStatus: existing.status,
              action: 'PURCHASE_ORDER_EDITED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes: 'Purchase order details updated',
            },
          },
        },
        include: {
          supplier: true,
          items: { include: { item: { include: { uom: true } } } },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_UPDATED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: existing.poNumber,
          beforeValue: { supplierId: existing.supplierId, totalAmount: existing.totalAmount.toString() },
          afterValue: { supplierId: updated.supplierId, totalAmount: updated.totalAmount.toString() },
        },
        tx,
      );

      return updated;
    });
  }

  async deleteOrCancelPurchaseOrder(poId: string, reason: string | undefined, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.purchaseOrder.findUnique({
        where: { id: poId },
        include: { _count: { select: { goodsReceipts: true, supplierInvoices: true } } },
      });
      if (!existing) throw new NotFoundException('Purchase Order not found.');

      if (existing.status === PurchaseOrderStatus.COMPLETED) {
        throw new BadRequestException('Completed Purchase Orders linked to verified stock cannot be deleted.');
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      const isSafeHardDelete =
        (existing.status === PurchaseOrderStatus.DRAFT || existing.status === PurchaseOrderStatus.PENDING_ACCEPTANCE) &&
        existing._count.goodsReceipts === 0 &&
        existing._count.supplierInvoices === 0 &&
        !existing.acceptedAt;

      if (isSafeHardDelete) {
        await tx.purchaseOrder.delete({ where: { id: poId } });
        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorEmail: actor.email,
            action: 'PURCHASE_ORDER_DELETED',
            entityType: 'PurchaseOrder',
            entityId: poId,
            referenceNo: existing.poNumber,
            beforeValue: { status: existing.status, totalAmount: existing.totalAmount.toString() },
          },
          tx,
        );
        return { action: 'DELETED', poNumber: existing.poNumber, message: `Purchase Order ${existing.poNumber} permanently deleted.` };
      }

      const cancelNote = reason?.trim() || 'Cancelled by authorized user';
      await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: PurchaseOrderStatus.CANCELLED,
          cancellationReason: cancelNote,
          statusHistory: {
            create: {
              fromStatus: existing.status,
              toStatus: PurchaseOrderStatus.CANCELLED,
              action: 'PURCHASE_ORDER_CANCELLED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes: cancelNote,
            },
          },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_CANCELLED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: existing.poNumber,
          beforeValue: { status: existing.status },
          afterValue: { status: PurchaseOrderStatus.CANCELLED, reason: cancelNote },
        },
        tx,
      );

      return {
        action: 'CANCELLED',
        poNumber: existing.poNumber,
        message: `Purchase Order ${existing.poNumber} has been cancelled (preserved for audit & stock traceability).`,
      };
    });
  }

  /**
   * Role-based PO Acceptance (Owner/Admin, Accountant, or Inventory Manager).
   * Row-locked to prevent duplicate acceptance and race conditions.
   */
  async acceptPurchaseOrder(poId: string, notes: string | undefined, actor: AuthenticatedUser) {
    const authorizedRole = actor.roles.find((r) => PO_ACCEPTANCE_ALLOWED_ROLES.includes(r));
    if (!authorizedRole) {
      throw new ForbiddenException(
        'Only Owner/Admin, Accountant, or Inventory Manager is authorized to accept a Purchase Order.',
      );
    }

    return this.prisma.runInTransaction(async (tx) => {
      // Lock row atomically to prevent concurrent duplicate acceptance
      const locked = await tx.$queryRaw<Array<{ id: string; status: string; accepted_at: Date | null }>>`
        SELECT id, status::text, accepted_at FROM purchase_orders WHERE id = ${poId} FOR UPDATE
      `;
      if (!locked || locked.length === 0) {
        throw new NotFoundException('Purchase Order not found.');
      }

      const po = await tx.purchaseOrder.findUniqueOrThrow({ where: { id: poId } });

      if (po.acceptedAt || po.status === PurchaseOrderStatus.ACCEPTED) {
        throw new ConflictException(
          `Purchase Order ${po.poNumber} has already been accepted by ${po.acceptedByName || 'an authorized user'} (${po.acceptedByRole || 'Authorized Role'}).`,
        );
      }

      const acceptableStatuses: PurchaseOrderStatus[] = [
        PurchaseOrderStatus.DRAFT,
        PurchaseOrderStatus.PENDING_ACCEPTANCE,
        PurchaseOrderStatus.ISSUED,
      ];
      if (!acceptableStatuses.includes(po.status)) {
        throw new BadRequestException(`Purchase Order in status ${po.status} cannot be accepted.`);
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      const now = new Date();

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: PurchaseOrderStatus.ACCEPTED,
          approvedById: actor.userId,
          acceptedById: actor.userId,
          acceptedByRole: authorizedRole,
          acceptedByName: actorDisplay.name,
          acceptedAt: now,
          statusHistory: {
            create: {
              fromStatus: po.status,
              toStatus: PurchaseOrderStatus.ACCEPTED,
              action: 'PURCHASE_ORDER_ACCEPTED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: authorizedRole,
              notes: notes?.trim() || `Accepted by ${actorDisplay.name} (${authorizedRole})`,
            },
          },
        },
        include: {
          supplier: true,
          items: { include: { item: { include: { uom: true } } } },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_ACCEPTED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: po.poNumber,
          beforeValue: { status: po.status },
          afterValue: {
            status: PurchaseOrderStatus.ACCEPTED,
            acceptedById: actor.userId,
            acceptedByRole: authorizedRole,
            acceptedByName: actorDisplay.name,
            acceptedAt: now.toISOString(),
          },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Advances or updates PO workflow status with strict guards (cannot mark COMPLETED without receiving + verification).
   */
  async updatePurchaseOrderStatus(
    poId: string,
    input: { status: PurchaseOrderStatus; notes?: string | null; discrepancyNotes?: string | null },
    actor: AuthenticatedUser,
  ) {
    const allowedRole = actor.roles.find((r) => PO_ACCEPTANCE_ALLOWED_ROLES.includes(r));
    if (!allowedRole) {
      throw new ForbiddenException('You are not authorized to update Purchase Order workflow status.');
    }

    if (input.status === PurchaseOrderStatus.ACCEPTED) {
      return this.acceptPurchaseOrder(poId, input.notes || undefined, actor);
    }

    return this.prisma.runInTransaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id: poId },
        include: { _count: { select: { goodsReceipts: true } } },
      });
      if (!po) throw new NotFoundException('Purchase Order not found.');

      if (po.status === PurchaseOrderStatus.CANCELLED) {
        throw new BadRequestException('Cancelled Purchase Orders cannot be modified.');
      }
      if (po.status === PurchaseOrderStatus.COMPLETED) {
        throw new BadRequestException('Completed Purchase Orders cannot change status.');
      }
      // Manual workflow transitions allowed through this endpoint. Receiving, verification and
      // cancellation have dedicated endpoints (GRN, verify, cancel) so they cannot be bypassed here.
      const manualTransitions: Partial<Record<PurchaseOrderStatus, PurchaseOrderStatus[]>> = {
        [PurchaseOrderStatus.DRAFT]: [PurchaseOrderStatus.PENDING_ACCEPTANCE],
        [PurchaseOrderStatus.ACCEPTED]: [PurchaseOrderStatus.IN_TRANSIT],
        [PurchaseOrderStatus.ISSUED]: [PurchaseOrderStatus.IN_TRANSIT],
        [PurchaseOrderStatus.RECEIVED]: [PurchaseOrderStatus.UNDER_VERIFICATION, PurchaseOrderStatus.COMPLETED],
        [PurchaseOrderStatus.PARTIALLY_RECEIVED]: [PurchaseOrderStatus.UNDER_VERIFICATION],
        [PurchaseOrderStatus.UNDER_VERIFICATION]: [PurchaseOrderStatus.COMPLETED],
      };
      const sameStatusUpdate = input.status === po.status && input.discrepancyNotes !== undefined;
      if (!sameStatusUpdate && !(manualTransitions[po.status] ?? []).includes(input.status)) {
        throw new BadRequestException(
          `Invalid status change from ${po.status} to ${input.status}. Use the receiving, verification or cancellation actions for those steps.`,
        );
      }
      if (input.status === PurchaseOrderStatus.COMPLETED) {
        if (po._count.goodsReceipts === 0) {
          throw new BadRequestException('Cannot mark PO as Completed before materials are received.');
        }
        if (!po.verifiedAt) {
          throw new BadRequestException('Cannot mark PO as Completed before material verification is completed.');
        }
      }
      const transitAllowedStatuses: PurchaseOrderStatus[] = [
        PurchaseOrderStatus.ACCEPTED,
        PurchaseOrderStatus.ISSUED,
      ];
      if (input.status === PurchaseOrderStatus.IN_TRANSIT && !transitAllowedStatuses.includes(po.status)) {
        throw new BadRequestException('Purchase Order must be accepted before marking as Dispatched / In Transit.');
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      const now = new Date();
      const extraData: any = {};
      if (input.status === PurchaseOrderStatus.IN_TRANSIT) extraData.dispatchedAt = now;
      if (input.status === PurchaseOrderStatus.COMPLETED) {
        extraData.completedById = actor.userId;
        extraData.completedAt = now;
      }
      if (input.discrepancyNotes !== undefined) extraData.discrepancyNotes = input.discrepancyNotes;

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: input.status,
          ...extraData,
          statusHistory: {
            create: {
              fromStatus: po.status,
              toStatus: input.status,
              action: `STATUS_CHANGED_TO_${input.status}`,
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: allowedRole,
              notes: input.notes || input.discrepancyNotes || `Status updated to ${input.status}`,
            },
          },
        },
        include: {
          supplier: true,
          items: { include: { item: { include: { uom: true } } } },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_STATUS_UPDATED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: po.poNumber,
          beforeValue: { status: po.status },
          afterValue: { status: input.status, notes: input.notes, discrepancyNotes: input.discrepancyNotes },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Records a Goods Receipt Note (GRN) supporting partial deliveries & accepted/rejected splits.
   * Inventory increases ONLY by `acceptedQuantity`.
   * NEVER auto-marks PO as COMPLETED — requires explicit material verification step.
   */
  async receiveGoods(poId: string, input: any, actor: AuthenticatedUser) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: poId },
      include: { items: { include: { item: true } } },
    });
    if (!po) throw new NotFoundException('Purchase order not found.');

    const receivableStatuses: PurchaseOrderStatus[] = [
      PurchaseOrderStatus.ACCEPTED,
      PurchaseOrderStatus.ISSUED,
      PurchaseOrderStatus.IN_TRANSIT,
      PurchaseOrderStatus.PARTIALLY_RECEIVED,
    ];
    if (!receivableStatuses.includes(po.status)) {
      throw new BadRequestException(
        `Cannot receive goods when PO status is ${po.status}. Ensure the PO is Accepted first.`,
      );
    }

    const poItemMap = new Map(po.items.map((i) => [i.id, i]));

    return this.prisma.runInTransaction(async (tx) => {
      const actorDisplay = await this.getActorDisplay(tx, actor);
      const grnNumber = await this.sequenceService.next('GRN', tx);
      const grnLines: any[] = [];
      let hasDiscrepancy = false;

      for (const line of input.items) {
        const poItem = poItemMap.get(line.purchaseOrderItemId);
        if (!poItem) {
          throw new BadRequestException(`PO item ${line.purchaseOrderItemId} does not belong to this PO.`);
        }

        const received = new Decimal(line.receivedQuantity);
        const accepted = new Decimal(line.acceptedQuantity);
        const rejected = new Decimal(line.rejectedQuantity ?? '0');

        if (!accepted.plus(rejected).equals(received)) {
          throw new BadRequestException(
            `Accepted (${accepted}) + Rejected (${rejected}) must equal Received (${received}) for ${poItem.item.name}.`,
          );
        }

        const remaining = new Decimal(poItem.orderedQuantity.toString()).minus(
          poItem.receivedQuantity.toString(),
        );
        if (accepted.greaterThan(remaining)) {
          throw new BadRequestException(
            `Accepted quantity (${accepted}) exceeds remaining open PO quantity (${remaining}) for ${poItem.item.name}.`,
          );
        }

        if (rejected.gt(0)) hasDiscrepancy = true;

        if (accepted.greaterThan(0)) {
          await this.inventoryLedger.recordMovement(tx, {
            itemId: poItem.itemId,
            locationId: input.locationId,
            destLocationId: input.locationId,
            transactionType: InventoryTransactionType.PURCHASE_RECEIPT,
            quantityDelta: accepted,
            unitCost: poItem.unitRate.toString(),
            referenceType: 'GoodsReceipt',
            referenceNumber: grnNumber,
            reason: `GRN ${grnNumber} for PO ${po.poNumber}`,
            performedById: actor.userId,
          });
        }

        await tx.purchaseOrderItem.update({
          where: { id: poItem.id },
          data: {
            receivedQuantity: new Decimal(poItem.receivedQuantity.toString()).plus(accepted).toFixed(4),
            rejectedQuantity: new Decimal(poItem.rejectedQuantity.toString()).plus(rejected).toFixed(4),
          },
        });

        grnLines.push({
          purchaseOrderItemId: poItem.id,
          itemId: poItem.itemId,
          receivedQuantity: received.toFixed(4),
          acceptedQuantity: accepted.toFixed(4),
          rejectedQuantity: rejected.toFixed(4),
          unitCost: poItem.unitRate.toString(),
          rejectionReason: line.rejectionReason ?? null,
        });
      }

      const grn = await tx.goodsReceipt.create({
        data: {
          grnNumber,
          purchaseOrderId: po.id,
          locationId: input.locationId,
          receivedById: actor.userId,
          challanRef: input.challanRef ?? null,
          verificationStatus: hasDiscrepancy ? 'DISCREPANCY' : 'PENDING',
          notes: input.notes ?? null,
          items: { create: grnLines },
        },
        include: { items: true },
      });

      const refreshedItems = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: po.id } });
      const allReceived = refreshedItems.every((i) =>
        new Decimal(i.receivedQuantity.toString()).greaterThanOrEqualTo(i.orderedQuantity.toString()),
      );
      const nextStatus = allReceived ? PurchaseOrderStatus.RECEIVED : PurchaseOrderStatus.PARTIALLY_RECEIVED;

      await tx.purchaseOrder.update({
        where: { id: po.id },
        data: {
          status: nextStatus,
          receivedAt: new Date(),
          statusHistory: {
            create: {
              fromStatus: po.status,
              toStatus: nextStatus,
              action: 'MATERIAL_RECEIVED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes: `GRN ${grnNumber} recorded${input.notes ? ` — ${input.notes}` : ''}`,
            },
          },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'GOODS_RECEIPT_RECORDED',
          entityType: 'GoodsReceipt',
          entityId: grn.id,
          referenceNo: grnNumber,
          afterValue: { poNumber: po.poNumber, poStatus: nextStatus },
        },
        tx,
      );

      return { grn, poStatus: nextStatus };
    });
  }

  /**
   * Warehouse Material Verification step (required before PO can be marked Completed).
   */
  async verifyPurchaseOrder(
    poId: string,
    input: { approved: boolean; discrepancyNotes?: string | null; notes?: string | null; completeOrder?: boolean },
    actor: AuthenticatedUser,
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id: poId },
        include: { goodsReceipts: true },
      });
      if (!po) throw new NotFoundException('Purchase Order not found.');

      if (po.goodsReceipts.length === 0) {
        throw new BadRequestException('Cannot verify materials before at least one Goods Receipt (GRN) is recorded.');
      }
      if (po.status === PurchaseOrderStatus.CANCELLED || po.status === PurchaseOrderStatus.COMPLETED) {
        throw new BadRequestException(`Purchase Order in status ${po.status} cannot be verified.`);
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      const now = new Date();
      const markCompleted = Boolean(input.approved && input.completeOrder);
      const nextStatus = markCompleted ? PurchaseOrderStatus.COMPLETED : PurchaseOrderStatus.UNDER_VERIFICATION;

      await tx.goodsReceipt.updateMany({
        where: { purchaseOrderId: poId },
        data: {
          verificationStatus: input.approved ? 'VERIFIED' : 'DISCREPANCY',
          verifiedById: actor.userId,
          verifiedAt: now,
          ...(input.discrepancyNotes ? { discrepancyNotes: input.discrepancyNotes } : {}),
        },
      });

      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: nextStatus,
          verifiedById: input.approved ? actor.userId : po.verifiedById,
          verifiedByName: input.approved ? actorDisplay.name : po.verifiedByName,
          verifiedAt: input.approved ? now : po.verifiedAt,
          ...(markCompleted ? { completedById: actor.userId, completedAt: now } : {}),
          ...(input.discrepancyNotes !== undefined ? { discrepancyNotes: input.discrepancyNotes } : {}),
          statusHistory: {
            create: {
              fromStatus: po.status,
              toStatus: nextStatus,
              action: markCompleted
                ? 'MATERIAL_VERIFIED_AND_COMPLETED'
                : input.approved
                  ? 'MATERIAL_VERIFIED'
                  : 'DISCREPANCY_REPORTED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes:
                input.discrepancyNotes ||
                input.notes ||
                (input.approved ? 'Materials verified against PO' : 'Discrepancy reported during verification'),
            },
          },
        },
        include: {
          supplier: true,
          items: { include: { item: { include: { uom: true } } } },
          goodsReceipts: true,
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: markCompleted ? 'PURCHASE_ORDER_COMPLETED' : 'PURCHASE_ORDER_VERIFIED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: po.poNumber,
          beforeValue: { status: po.status },
          afterValue: {
            status: nextStatus,
            approved: input.approved,
            discrepancyNotes: input.discrepancyNotes || null,
          },
        },
        tx,
      );

      return updated;
    });
  }

  async completePurchaseOrder(poId: string, notes: string | undefined, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const po = await tx.purchaseOrder.findUnique({
        where: { id: poId },
        include: { _count: { select: { goodsReceipts: true } } },
      });
      if (!po) throw new NotFoundException('Purchase Order not found.');
      if (po._count.goodsReceipts === 0) {
        throw new BadRequestException('Materials must be received before marking this Purchase Order as Completed.');
      }
      if (!po.verifiedAt) {
        throw new BadRequestException('Material verification must be completed before marking this Purchase Order as Completed.');
      }
      if (po.status === PurchaseOrderStatus.COMPLETED) {
        return po;
      }

      const actorDisplay = await this.getActorDisplay(tx, actor);
      const now = new Date();
      const updated = await tx.purchaseOrder.update({
        where: { id: poId },
        data: {
          status: PurchaseOrderStatus.COMPLETED,
          completedById: actor.userId,
          completedAt: now,
          statusHistory: {
            create: {
              fromStatus: po.status,
              toStatus: PurchaseOrderStatus.COMPLETED,
              action: 'PURCHASE_ORDER_COMPLETED',
              performedById: actor.userId,
              performedByName: actorDisplay.name,
              performedByRole: actorDisplay.role,
              notes: notes?.trim() || 'Receiving and verification completed',
            },
          },
        },
        include: {
          supplier: true,
          items: { include: { item: { include: { uom: true } } } },
          statusHistory: { orderBy: { createdAt: 'desc' }, take: 10 },
        },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'PURCHASE_ORDER_COMPLETED',
          entityType: 'PurchaseOrder',
          entityId: poId,
          referenceNo: po.poNumber,
          beforeValue: { status: po.status },
          afterValue: { status: PurchaseOrderStatus.COMPLETED, completedAt: now.toISOString() },
        },
        tx,
      );

      return updated;
    });
  }

  // ==========================================================================
  // SUPPLIER INVOICES & PAYMENTS
  // ==========================================================================

  async recordSupplierInvoice(input: any, actor: AuthenticatedUser) {
    const sub = new Decimal(input.subtotal);
    const tax = new Decimal(input.taxAmount ?? '0');
    const total = sub.plus(tax).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

    const inv = await this.prisma.supplierInvoice.create({
      data: {
        supplierId: input.supplierId,
        purchaseOrderId: input.purchaseOrderId ?? null,
        supplierBillNo: input.supplierBillNo,
        billDate: new Date(input.billDate),
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        subtotal: sub.toFixed(2),
        taxAmount: tax.toFixed(2),
        totalAmount: total.toFixed(2),
        status: InvoiceStatus.ISSUED,
        recordedById: actor.userId,
        notes: input.notes ?? null,
      },
    });

    await this.auditService.record({
      actorUserId: actor.userId,
      actorEmail: actor.email,
      action: 'SUPPLIER_INVOICE_RECORDED',
      entityType: 'SupplierInvoice',
      entityId: inv.id,
      referenceNo: inv.supplierBillNo,
      afterValue: { totalAmount: total.toFixed(2) },
    });

    return inv;
  }

  async listSupplierInvoices(query: PaginationQuery) {
    const skip = (query.page - 1) * query.limit;
    const [data, total] = await Promise.all([
      this.prisma.supplierInvoice.findMany({
        skip,
        take: query.limit,
        orderBy: { billDate: 'desc' },
        include: { supplier: { select: { id: true, supplierCode: true, name: true } } },
      }),
      this.prisma.supplierInvoice.count(),
    ]);
    return {
      data,
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async recordSupplierPayment(input: any, actor: AuthenticatedUser) {
    const amount = new Decimal(input.amount);
    if (amount.lte(0)) throw new BadRequestException('Payment amount must be positive.');

    return this.prisma.runInTransaction(async (tx) => {
      const paymentNo = await this.sequenceService.next('SUP_PAY', tx);
      const pay = await tx.supplierPayment.create({
        data: {
          paymentNo,
          supplierId: input.supplierId,
          supplierInvoiceId: input.supplierInvoiceId ?? null,
          paymentDate: input.paymentDate ? new Date(input.paymentDate) : new Date(),
          amount: amount.toFixed(2),
          paymentMode: input.paymentMode,
          referenceNo: input.referenceNo ?? null,
          recordedById: actor.userId,
          notes: input.notes ?? null,
        },
      });

      if (input.supplierInvoiceId) {
        const bill = await tx.supplierInvoice.findUniqueOrThrow({ where: { id: input.supplierInvoiceId } });
        const newPaid = new Decimal(bill.paidAmount.toString()).plus(amount);
        const total = new Decimal(bill.totalAmount.toString());
        const status = newPaid.gte(total) ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;
        await tx.supplierInvoice.update({
          where: { id: bill.id },
          data: { paidAmount: newPaid.toFixed(2), status },
        });
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'SUPPLIER_PAYMENT_RECORDED',
          entityType: 'SupplierPayment',
          entityId: pay.id,
          referenceNo: paymentNo,
          afterValue: { amount: amount.toFixed(2), paymentMode: input.paymentMode },
        },
        tx,
      );

      return pay;
    });
  }
}
