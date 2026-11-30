import { z } from 'zod';
import { EmployeeCategory, EmployeeStatus, ProductionCostType, ScrapCategory } from '../enums';
import { POSITIVE_MONEY_REGEX, POSITIVE_QTY_REGEX } from '../utils/decimal';
import { strongPasswordSchema } from './index';

export const createEmployeeSchema = z.object({
  fullName: z.string().trim().min(2, 'Employee name is required').max(120),
  employeeCode: z.string().trim().max(40).optional().nullable(),
  employeeCategory: z.nativeEnum(EmployeeCategory).default(EmployeeCategory.FACTORY_STAFF),
  mobile: z.string().trim().max(25).optional().default(''),
  email: z.string().trim().email().toLowerCase().optional().or(z.literal('')).default(''),
  designation: z.string().trim().max(100).optional().default('Staff'),
  department: z.string().trim().max(100).optional().default('Production'),
  joiningDate: z.string().optional().default(''),
  assignedLocationId: z.string().uuid().optional().nullable(),
  hourlyLaborRate: z.string().regex(POSITIVE_MONEY_REGEX).optional().nullable(),
  status: z.nativeEnum(EmployeeStatus).optional().default(EmployeeStatus.ACTIVE),
  createPortalLogin: z.boolean().default(false),
  portalPassword: strongPasswordSchema.optional(),
});

export const updateEmployeeSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  employeeCode: z.string().trim().min(2).max(40).optional(),
  employeeCategory: z.nativeEnum(EmployeeCategory).optional(),
  mobile: z.string().trim().max(25).optional(),
  email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
  designation: z.string().trim().min(1).max(100).optional(),
  department: z.string().trim().min(1).max(100).optional(),
  joiningDate: z.string().optional(),
  assignedLocationId: z.string().uuid().optional().nullable(),
  hourlyLaborRate: z.string().regex(POSITIVE_MONEY_REGEX).optional().nullable(),
  status: z.nativeEnum(EmployeeStatus).optional(),
});

export const createJobCardSchema = z
  .object({
    finishedProductId: z.string().uuid(),
    targetQuantity: z.string().regex(POSITIVE_QTY_REGEX),
    locationId: z.string().uuid(),
    supervisorId: z.string().uuid().optional().nullable(),
    employeeIds: z.array(z.string().uuid()).default([]),
    workerNames: z.array(z.string().trim().min(2).max(120)).default([]),
    plannedStartDate: z.string().optional().nullable(),
    plannedCompletionDate: z.string().optional().nullable(),
    notes: z.string().trim().max(2000).optional().nullable(),
    materials: z
      .array(
        z.object({
          itemId: z.string().uuid(),
          requiredQuantity: z.string().regex(POSITIVE_QTY_REGEX),
        }),
      )
      .min(1, 'Specify at least one required raw material'),
  })
  .refine((data) => data.employeeIds.length + data.workerNames.length > 0, {
    message: 'Assign at least one worker (select an employee or enter worker name)',
    path: ['employeeIds'],
  });

export const jobCardDailyUpdateSchema = z.object({
  workDate: z.string().optional(),
  employeeIds: z.array(z.string().uuid()).default([]),
  workerNames: z.array(z.string().trim().min(2).max(120)).default([]),
  completedToday: z.boolean().default(false),
  partialOutputQty: z.string().regex(POSITIVE_QTY_REGEX).optional().nullable(),
  notes: z.string().trim().min(2, 'Enter a brief daily progress note').max(2000),
});

export const completeAndCloseJobCardSchema = z.object({
  goodQuantity: z
    .string()
    .regex(/^\d+(\.\d{1,4})?$/, 'Enter produced good quantity (0 or more)'),
  destLocationId: z.string().uuid(),
  sourceLocationId: z.string().uuid().optional(),
  workerIds: z.array(z.string().uuid()).default([]),
  workerNames: z.array(z.string().trim().min(2).max(120)).default([]),
  materialsUsed: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        quantityUsed: z.string().regex(POSITIVE_QTY_REGEX),
      }),
    )
    .min(1, 'Specify raw materials required/used'),
  hasScrap: z.boolean().default(false),
  scrapItemId: z.string().uuid().optional().nullable(),
  scrapQuantity: z.string().regex(POSITIVE_QTY_REGEX).optional().nullable(),
  scrapCategory: z.nativeEnum(ScrapCategory).optional().nullable(),
  scrapCosting: z.string().regex(POSITIVE_MONEY_REGEX).optional().nullable(),
  scrapReason: z.string().trim().max(1000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const createMaterialRequestSchema = z.object({
  isReplacement: z.boolean().default(false),
  reason: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        requestedQuantity: z.string().regex(POSITIVE_QTY_REGEX),
      }),
    )
    .min(1),
});

export const issueMaterialSchema = z.object({
  employeeId: z.string().uuid(),
  itemId: z.string().uuid(),
  sourceLocationId: z.string().uuid(),
  quantity: z.string().regex(POSITIVE_QTY_REGEX),
  requestId: z.string().uuid().optional().nullable(),
  isReplacement: z.boolean().default(false),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const recordConsumptionSchema = z.object({
  itemId: z.string().uuid(),
  consumedQuantity: z.string().regex(POSITIVE_QTY_REGEX),
  defectiveQuantity: z.string().regex(POSITIVE_QTY_REGEX).default('0'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const returnMaterialSchema = z.object({
  employeeId: z.string().uuid().optional(),
  itemId: z.string().uuid(),
  destLocationId: z.string().uuid(),
  quantity: z.string().regex(POSITIVE_QTY_REGEX),
  reason: z.string().trim().min(3).max(255),
});

export const recordProductionOutputSchema = z.object({
  goodQuantity: z.string().regex(POSITIVE_QTY_REGEX),
  rejectedQuantity: z.string().regex(POSITIVE_QTY_REGEX).default('0'),
  destLocationId: z.string().uuid(),
  laborHours: z.coerce.number().min(0).max(1000).optional().nullable(),
  batchNumber: z.string().trim().max(60).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const addProductionCostSchema = z.object({
  costType: z.nativeEnum(ProductionCostType),
  description: z.string().trim().min(3).max(255),
  amount: z.string().regex(POSITIVE_MONEY_REGEX),
});

export const reopenJobCardSchema = z.object({
  reason: z.string().trim().min(5, 'Audit reason is required to reopen a closed Job Card').max(1000),
});

export const createScrapRecordSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.string().regex(POSITIVE_QTY_REGEX),
  category: z.nativeEnum(ScrapCategory),
  reason: z.string().trim().min(3).max(1000),
  jobCardId: z.string().uuid().optional().nullable(),
  employeeId: z.string().uuid().optional().nullable(),
  productionBatch: z.string().trim().max(60).optional().nullable(),
  locationId: z.string().uuid(),
  estimatedValue: z.string().regex(POSITIVE_MONEY_REGEX).default('0.00'),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const createBulkScrapRecordSchema = z.object({
  jobCardId: z.string().uuid().optional().nullable(),
  employeeId: z.string().uuid().optional().nullable(),
  productionBatch: z.string().trim().max(60).optional().nullable(),
  locationId: z.string().uuid(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        itemId: z.string().uuid(),
        quantity: z.string().regex(POSITIVE_QTY_REGEX),
        category: z.nativeEnum(ScrapCategory),
        reason: z.string().trim().min(3).max(1000),
        estimatedValue: z.string().regex(POSITIVE_MONEY_REGEX).default('0.00'),
      }),
    )
    .min(1, 'Add at least one scrap product'),
});

export const verifyScrapSchema = z.object({
  approved: z.boolean(),
  scrapStorageLocationId: z.string().uuid().optional(),
  estimatedValue: z.string().regex(POSITIVE_MONEY_REGEX).optional(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const disposeScrapSchema = z.object({
  disposalType: z.enum(['REUSED', 'SOLD', 'DISPOSED']),
  quantity: z.string().regex(POSITIVE_QTY_REGEX),
  saleValue: z.string().regex(POSITIVE_MONEY_REGEX).default('0.00'),
  buyerName: z.string().trim().max(160).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});
