import { z } from 'zod';
import { PaymentMode } from '../enums';
import { POSITIVE_MONEY_REGEX, POSITIVE_QTY_REGEX } from '../utils/decimal';

export const createSalesInvoiceSchema = z.object({
  dealerId: z.string().uuid(),
  orderId: z.string().uuid().optional().nullable(),
  invoiceDate: z.string().optional(),
  dueDate: z.string().optional(),
  discountPercent: z.coerce.number().min(0).max(100).default(0),
  paymentTerms: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  initialPayment: z
    .object({
      amount: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid payment amount'),
      paymentMode: z.nativeEnum(PaymentMode),
      paymentDate: z.string().optional(),
      transactionRef: z.string().trim().max(120).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .optional()
    .nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        description: z.string().trim().max(255).optional(),
        quantity: z.string().regex(POSITIVE_QTY_REGEX, 'Enter a valid quantity'),
        unitRate: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid unit rate'),
        taxRate: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .min(1, 'At least one invoice item is required'),
});

export const updateSalesInvoiceSchema = z.object({
  dueDate: z.string().optional(),
  paymentTerms: z.string().trim().max(120).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
  discountPercent: z.coerce.number().min(0).max(100).optional(),
  totalAmountOverride: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid total amount').optional(),
  paidAmountAdjustment: z
    .object({
      newPaidAmount: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid paid amount'),
      paymentMode: z.nativeEnum(PaymentMode).default(PaymentMode.BANK_TRANSFER),
      paymentDate: z.string().optional(),
      transactionRef: z.string().trim().max(120).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        description: z.string().trim().max(255).optional(),
        quantity: z.string().regex(POSITIVE_QTY_REGEX, 'Enter a valid quantity'),
        unitRate: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid unit rate'),
        taxRate: z.coerce.number().min(0).max(100).default(0),
      }),
    )
    .min(1)
    .optional(),
  revisionReason: z.string().trim().min(3, 'Provide a brief reason for editing this invoice').max(1000),
});

export const voidInvoiceSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(1000),
});

export const recordPaymentSchema = z.object({
  dealerId: z.string().uuid(),
  paymentDate: z.string().optional(),
  amount: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid payment amount'),
  paymentMode: z.nativeEnum(PaymentMode),
  transactionRef: z
    .string()
    .trim()
    .min(1, 'Transaction Reference / UTR / Cheque No is required')
    .max(120),
  notes: z.string().trim().max(2000).optional().nullable(),
  allocations: z
    .array(
      z.object({
        invoiceId: z.string().uuid(),
        allocatedAmount: z.string().regex(POSITIVE_MONEY_REGEX),
      }),
    )
    .default([]),
});

export const reversePaymentSchema = z.object({
  reason: z.string().trim().min(5, 'Reversal reason is required').max(1000),
});

export const dealerSubmitPaymentSchema = z.object({
  invoiceId: z.string().uuid(),
  paymentType: z.enum(['FULL', 'PARTIAL']),
  amount: z.string().regex(POSITIVE_MONEY_REGEX, 'Enter a valid payment amount'),
  paymentMode: z.nativeEnum(PaymentMode),
  transactionRef: z.string().trim().max(120).optional().nullable(),
  partialPaymentReason: z.string().trim().max(1000).optional().nullable(),
  expectedBalanceDate: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(1500).optional().nullable(),
});

export const verifyPaymentDecisionSchema = z.object({
  action: z.enum(['VERIFY', 'REJECT']),
  reason: z.string().trim().max(1000).optional().nullable(),
});

export const createCreditNoteSchema = z.object({
  dealerId: z.string().uuid(),
  invoiceId: z.string().uuid().optional().nullable(),
  amount: z.string().regex(POSITIVE_MONEY_REGEX),
  reason: z.string().trim().min(5).max(1000),
});

export const createExpenseSchema = z.object({
  categoryId: z.string().uuid(),
  expenseDate: z.string(),
  amount: z.string().regex(POSITIVE_MONEY_REGEX),
  paymentMode: z.nativeEnum(PaymentMode),
  vendorName: z.string().trim().max(160).optional().nullable(),
  referenceNo: z.string().trim().max(100).optional().nullable(),
  description: z.string().trim().min(3).max(2000),
});

export const recordSupplierInvoiceSchema = z.object({
  supplierId: z.string().uuid(),
  purchaseOrderId: z.string().uuid().optional().nullable(),
  supplierBillNo: z.string().trim().min(1).max(80),
  billDate: z.string(),
  dueDate: z.string().optional().nullable(),
  subtotal: z.string().regex(POSITIVE_MONEY_REGEX),
  taxAmount: z.string().regex(POSITIVE_MONEY_REGEX).default('0.00'),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const recordSupplierPaymentSchema = z.object({
  supplierId: z.string().uuid(),
  supplierInvoiceId: z.string().uuid().optional().nullable(),
  paymentDate: z.string().optional(),
  amount: z.string().regex(POSITIVE_MONEY_REGEX),
  paymentMode: z.nativeEnum(PaymentMode),
  referenceNo: z.string().trim().max(100).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});
