import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import {
  PERMISSIONS,
  cancelPurchaseOrderSchema,
  createGoodsReceiptSchema,
  createPurchaseOrderSchema,
  createSupplierSchema,
  paginationQuerySchema,
  recordSupplierInvoiceSchema,
  recordSupplierPaymentSchema,
  updatePoStatusSchema,
  updatePurchaseOrderSchema,
  updateSupplierSchema,
  verifyPurchaseOrderSchema,
} from '@erp/shared';
import { z } from 'zod';
import {
  CurrentUser,
  RequireIdempotency,
  RequirePermissions,
} from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthenticatedUser } from '../../common/types/auth-user.type';
import { PurchasingService } from './purchasing.service';

const poQuerySchema = paginationQuerySchema.extend({
  status: z.string().optional(),
  supplierId: z.string().uuid().optional(),
});

@Controller('purchasing')
export class PurchasingController {
  constructor(private readonly purchasingService: PurchasingService) { }

  @Get('suppliers')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_READ)
  listSuppliers(@Query(new ZodValidationPipe(paginationQuerySchema)) query: any) {
    return this.purchasingService.listSuppliers(query);
  }

  @Post('suppliers')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_MANAGE)
  createSupplier(
    @Body(new ZodValidationPipe(createSupplierSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.createSupplier(body, actor);
  }

  @Patch('suppliers/:id')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_MANAGE)
  updateSupplier(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSupplierSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.updateSupplier(id, body, actor);
  }

  @Delete('suppliers/:id')
  @RequirePermissions(PERMISSIONS.SUPPLIERS_MANAGE)
  deleteSupplier(@Param('id') id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.purchasingService.deleteSupplier(id, actor);
  }

  @Get('purchase-orders')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  listPOs(@Query(new ZodValidationPipe(poQuerySchema)) query: any) {
    return this.purchasingService.listPurchaseOrders(query);
  }

  @Get('purchase-orders/:id')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  findPO(@Param('id') id: string) {
    return this.purchasingService.findPurchaseOrder(id);
  }

  @Post('purchase-orders')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  createPO(
    @Body(new ZodValidationPipe(createPurchaseOrderSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.createPurchaseOrder(body, actor);
  }

  @Patch('purchase-orders/:id')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  updatePO(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePurchaseOrderSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.updatePurchaseOrder(id, body, actor);
  }

  @Delete('purchase-orders/:id')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  deleteOrCancelPO(
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.deleteOrCancelPurchaseOrder(id, body?.reason, actor);
  }

  @Post('purchase-orders/:id/cancel')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  cancelPO(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(cancelPurchaseOrderSchema)) body: { reason: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.deleteOrCancelPurchaseOrder(id, body.reason, actor);
  }

  @Post('purchase-orders/:id/accept')
  @RequirePermissions(PERMISSIONS.PURCHASES_ACCEPT)
  acceptPO(
    @Param('id') id: string,
    @Body() body: { notes?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.acceptPurchaseOrder(id, body?.notes, actor);
  }

  @Post('purchase-orders/:id/status')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  updatePOStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updatePoStatusSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.updatePurchaseOrderStatus(id, body, actor);
  }

  @Post('purchase-orders/:id/receipts')
  @RequirePermissions(PERMISSIONS.GRN_RECEIVE)
  @RequireIdempotency()
  receiveGoods(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(createGoodsReceiptSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.receiveGoods(id, body, actor);
  }

  @Post('purchase-orders/:id/verify')
  @RequirePermissions(PERMISSIONS.GRN_RECEIVE)
  verifyPO(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(verifyPurchaseOrderSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.verifyPurchaseOrder(id, body, actor);
  }

  @Post('purchase-orders/:id/complete')
  @RequirePermissions(PERMISSIONS.GRN_RECEIVE)
  completePO(
    @Param('id') id: string,
    @Body() body: { notes?: string },
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.completePurchaseOrder(id, body?.notes, actor);
  }

  @Get('supplier-invoices')
  @RequirePermissions(PERMISSIONS.PURCHASES_READ)
  listSupplierInvoices(@Query(new ZodValidationPipe(paginationQuerySchema)) query: any) {
    return this.purchasingService.listSupplierInvoices(query);
  }

  @Post('supplier-invoices')
  @RequirePermissions(PERMISSIONS.PURCHASES_MANAGE)
  recordSupplierInvoice(
    @Body(new ZodValidationPipe(recordSupplierInvoiceSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.recordSupplierInvoice(body, actor);
  }

  @Post('supplier-payments')
  @RequirePermissions(PERMISSIONS.PAYMENTS_RECORD)
  @RequireIdempotency()
  recordSupplierPayment(
    @Body(new ZodValidationPipe(recordSupplierPaymentSchema)) body: any,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.purchasingService.recordSupplierPayment(body, actor);
  }
}
