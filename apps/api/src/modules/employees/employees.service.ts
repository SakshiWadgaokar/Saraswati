import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeCategory, EmployeeStatus, UserStatus } from '@prisma/client';
import { PaginationQuery, ROLES } from '@erp/shared';
import { PrismaService } from '../../common/prisma/prisma.service';
import { SequenceService } from '../../common/services/sequence.service';
import { AuditService } from '../../common/services/audit.service';
import { AuthService } from '../auth/auth.service';
import { AuthenticatedUser } from '../../common/types/auth-user.type';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: SequenceService,
    private readonly auditService: AuditService,
    private readonly authService: AuthService,
  ) {}

  async list(
    query: PaginationQuery & {
      status?: string;
      department?: string;
      designation?: string;
      employeeCategory?: string;
    },
  ) {
    const where: any = {};
    if (query.status) where.status = query.status;
    if (query.employeeCategory) where.employeeCategory = query.employeeCategory;
    if (query.department) where.department = { contains: query.department, mode: 'insensitive' };
    if (query.designation) where.designation = { contains: query.designation, mode: 'insensitive' };
    if (query.search) {
      where.OR = [
        { employeeCode: { contains: query.search, mode: 'insensitive' } },
        { fullName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { mobile: { contains: query.search, mode: 'insensitive' } },
        { designation: { contains: query.search, mode: 'insensitive' } },
        { department: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.limit;
    const [data, total, officeCount, factoryCount] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: query.sortOrder },
        include: {
          assignedLocation: { select: { id: true, code: true, name: true } },
          _count: {
            select: {
              jobCardAssignments: true,
              productionRecords: true,
              scrapRecords: true,
              activities: true,
            },
          },
        },
      }),
      this.prisma.employee.count({ where }),
      this.prisma.employee.count({ where: { employeeCategory: EmployeeCategory.OFFICE_STAFF } }),
      this.prisma.employee.count({ where: { employeeCategory: EmployeeCategory.FACTORY_STAFF } }),
    ]);

    return {
      data,
      counts: {
        all: officeCount + factoryCount,
        officeStaff: officeCount,
        factoryStaff: factoryCount,
      },
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  async create(input: any, actor: AuthenticatedUser) {
    return this.prisma.runInTransaction(async (tx) => {
      const customCode = input.employeeCode ? String(input.employeeCode).trim().toUpperCase() : '';
      const employeeCode = customCode || (await this.sequenceService.next('EMPLOYEE', tx, { useFiscalYear: false }));
      const duplicate = await tx.employee.findUnique({ where: { employeeCode } });
      if (duplicate) {
        throw new BadRequestException(`Employee ID "${employeeCode}" already exists.`);
      }

      const emailVal =
        input.email && String(input.email).trim().length > 0
          ? String(input.email).trim().toLowerCase()
          : `${employeeCode.toLowerCase().replace(/[^a-z0-9]/g, '')}@staff.local`;
      const joiningDate =
        input.joiningDate && String(input.joiningDate).trim().length > 0
          ? new Date(input.joiningDate)
          : new Date();
      const category = (input.employeeCategory as EmployeeCategory) || EmployeeCategory.FACTORY_STAFF;
      const defaultDept = category === EmployeeCategory.OFFICE_STAFF ? 'Administration' : 'Production';

      const employee = await tx.employee.create({
        data: {
          employeeCode,
          userId: null,
          fullName: input.fullName.trim(),
          mobile: (input.mobile || '').trim(),
          email: emailVal,
          employeeCategory: category,
          designation: (input.designation || 'Staff').trim(),
          department: (input.department || defaultDept).trim(),
          joiningDate,
          assignedLocationId: input.assignedLocationId ?? null,
          hourlyLaborRate: input.hourlyLaborRate ?? null,
          status: (input.status as EmployeeStatus) || EmployeeStatus.ACTIVE,
          createdById: actor.userId,
        },
        include: { assignedLocation: true },
      });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'EMPLOYEE_CREATED',
          entityType: 'Employee',
          entityId: employee.id,
          referenceNo: employeeCode,
          afterValue: {
            fullName: employee.fullName,
            employeeCode,
            employeeCategory: employee.employeeCategory,
            designation: employee.designation,
            department: employee.department,
          },
        },
        tx,
      );

      return employee;
    });
  }

  async update(id: string, input: any, actor: AuthenticatedUser) {
    const existing = await this.prisma.employee.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Employee not found.');

    const normalizedCode =
      input.employeeCode !== undefined ? String(input.employeeCode).trim().toUpperCase() : undefined;
    if (normalizedCode && normalizedCode !== existing.employeeCode) {
      const dup = await this.prisma.employee.findUnique({ where: { employeeCode: normalizedCode } });
      if (dup && dup.id !== id) {
        throw new BadRequestException(`Employee ID "${normalizedCode}" already exists.`);
      }
    }

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.employee.update({
        where: { id },
        data: {
          ...(normalizedCode !== undefined ? { employeeCode: normalizedCode } : {}),
          ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
          ...(input.employeeCategory !== undefined ? { employeeCategory: input.employeeCategory } : {}),
          ...(input.mobile !== undefined ? { mobile: input.mobile.trim() } : {}),
          ...(input.email !== undefined && String(input.email).trim()
            ? { email: String(input.email).trim().toLowerCase() }
            : {}),
          ...(input.designation !== undefined ? { designation: input.designation.trim() } : {}),
          ...(input.department !== undefined ? { department: input.department.trim() } : {}),
          ...(input.joiningDate !== undefined && String(input.joiningDate).trim()
            ? { joiningDate: new Date(input.joiningDate) }
            : {}),
          ...(input.assignedLocationId !== undefined ? { assignedLocationId: input.assignedLocationId } : {}),
          ...(input.hourlyLaborRate !== undefined ? { hourlyLaborRate: input.hourlyLaborRate } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
          updatedById: actor.userId,
        },
        include: { assignedLocation: true },
      });

      if (input.status && input.status !== EmployeeStatus.ACTIVE && existing.userId) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { status: UserStatus.INACTIVE },
        });
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'EMPLOYEE_UPDATED',
          entityType: 'Employee',
          entityId: id,
          referenceNo: updated.employeeCode,
          beforeValue: {
            fullName: existing.fullName,
            employeeCategory: existing.employeeCategory,
            status: existing.status,
            designation: existing.designation,
            department: existing.department,
          },
          afterValue: {
            fullName: updated.fullName,
            employeeCategory: updated.employeeCategory,
            status: updated.status,
            designation: updated.designation,
            department: updated.department,
          },
        },
        tx,
      );

      return updated;
    });
  }

  /**
   * Safely deletes an employee ONLY if they have zero historical production/job/material/activity records.
   * Otherwise deactivates them (status = INACTIVE) so historical attendance, payroll, and manufacturing records remain intact.
   */
  async remove(id: string, actor: AuthenticatedUser) {
    const existing = await this.prisma.employee.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            jobCardAssignments: true,
            supervisedCards: true,
            materialRequests: true,
            materialIssues: true,
            materialReturns: true,
            productionRecords: true,
            scrapRecords: true,
            activities: true,
          },
        },
      },
    });
    if (!existing) throw new NotFoundException('Employee not found.');

    const hasHistory =
      existing._count.jobCardAssignments > 0 ||
      existing._count.supervisedCards > 0 ||
      existing._count.materialRequests > 0 ||
      existing._count.materialIssues > 0 ||
      existing._count.materialReturns > 0 ||
      existing._count.productionRecords > 0 ||
      existing._count.scrapRecords > 0 ||
      existing._count.activities > 0;

    return this.prisma.runInTransaction(async (tx) => {
      if (hasHistory) {
        await tx.employee.update({
          where: { id },
          data: { status: EmployeeStatus.INACTIVE, updatedById: actor.userId },
        });

        if (existing.userId) {
          await tx.user.update({ where: { id: existing.userId }, data: { status: UserStatus.INACTIVE } });
          await tx.userSession.updateMany({
            where: { userId: existing.userId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }

        await this.auditService.record(
          {
            actorUserId: actor.userId,
            actorEmail: actor.email,
            action: 'EMPLOYEE_DEACTIVATED',
            entityType: 'Employee',
            entityId: id,
            referenceNo: existing.employeeCode,
            beforeValue: { status: existing.status, fullName: existing.fullName },
            afterValue: { status: EmployeeStatus.INACTIVE, reason: 'Preserved historical records' },
          },
          tx,
        );

        return {
          action: 'DEACTIVATED',
          message: `Employee "${existing.fullName}" has historical ERP records and was safely deactivated to preserve audit/transaction history.`,
        };
      }

      if (existing.userId) {
        await tx.user.update({ where: { id: existing.userId }, data: { status: UserStatus.INACTIVE } });
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.employee.delete({ where: { id } });

      await this.auditService.record(
        {
          actorUserId: actor.userId,
          actorEmail: actor.email,
          action: 'EMPLOYEE_DELETED',
          entityType: 'Employee',
          entityId: id,
          referenceNo: existing.employeeCode,
          beforeValue: {
            fullName: existing.fullName,
            employeeCategory: existing.employeeCategory,
            designation: existing.designation,
          },
        },
        tx,
      );

      return {
        action: 'DELETED',
        message: `Employee "${existing.fullName}" permanently deleted.`,
      };
    });
  }

  async getEmployeeSummary(employeeId: string, actor: AuthenticatedUser) {
    const isElevated = actor.roles.some((r) =>
      ([ROLES.SUPER_ADMIN, ROLES.ADMIN_MANAGER, ROLES.INVENTORY_MANAGER, ROLES.ACCOUNTANT] as string[]).includes(r),
    );
    const resolvedId = employeeId === 'me' ? actor.employeeId || '' : employeeId;
    if (!isElevated && actor.employeeId !== resolvedId) {
      throw new ForbiddenException('You can only view your own employee record.');
    }

    const employee = await this.prisma.employee.findUnique({
      where: { id: resolvedId },
      include: { assignedLocation: true },
    });
    if (!employee) throw new NotFoundException('Employee not found.');

    const [assignments, issuesAgg, returnsAgg, prodAgg, scrapAgg, recentActivity] = await Promise.all([
      this.prisma.jobCardAssignment.findMany({
        where: { employeeId: resolvedId, isActive: true },
        include: {
          jobCard: {
            include: {
              finishedProduct: { select: { sku: true, name: true, uom: { select: { code: true } } } },
              location: { select: { name: true } },
            },
          },
        },
        orderBy: { assignedAt: 'desc' },
      }),
      this.prisma.materialIssue.aggregate({
        where: { employeeId: resolvedId },
        _sum: { quantity: true },
        _count: true,
      }),
      this.prisma.materialReturn.aggregate({
        where: { employeeId: resolvedId },
        _sum: { quantity: true },
        _count: true,
      }),
      this.prisma.productionRecord.aggregate({
        where: { employeeId: resolvedId, recordType: 'OUTPUT' },
        _sum: { goodQuantity: true, rejectedQuantity: true },
      }),
      this.prisma.scrapRecord.aggregate({
        where: { employeeId: resolvedId },
        _sum: { quantity: true },
        _count: true,
      }),
      this.prisma.employeeActivity.findMany({
        where: { employeeId: resolvedId },
        orderBy: { occurredAt: 'desc' },
        take: 25,
      }),
    ]);

    const pendingJobCards = assignments.filter(
      (a) => !['COMPLETED', 'CLOSED', 'CANCELLED'].includes(a.jobCard.status),
    );
    const completedJobCards = assignments.filter((a) =>
      ['COMPLETED', 'CLOSED'].includes(a.jobCard.status),
    );

    return {
      employee,
      stats: {
        totalAssigned: assignments.length,
        pendingTasks: pendingJobCards.length,
        completedTasks: completedJobCards.length,
        totalMaterialIssuedQty: issuesAgg._sum.quantity?.toString() ?? '0',
        totalMaterialReturnedQty: returnsAgg._sum.quantity?.toString() ?? '0',
        totalProductionGoodQty: prodAgg._sum.goodQuantity?.toString() ?? '0',
        totalProductionRejectedQty: prodAgg._sum.rejectedQuantity?.toString() ?? '0',
        totalScrapQty: scrapAgg._sum.quantity?.toString() ?? '0',
        scrapCount: scrapAgg._count,
      },
      assignedJobCards: assignments.map((a) => a.jobCard),
      recentActivity,
    };
  }
}
