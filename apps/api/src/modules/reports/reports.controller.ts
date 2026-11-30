import { Controller, ForbiddenException, Get, Param, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { PERMISSIONS, ROLES } from '@erp/shared';
import { CurrentUser, RequirePermissions } from '../../common/decorators/auth.decorators';
import { AuthenticatedUser } from '../../common/types/auth-user.type';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  private assertReportPermission(type: string, actor: AuthenticatedUser) {
    if (actor.roles.includes(ROLES.SUPER_ADMIN)) return;
    const perms = new Set(actor.permissions);
    const hasAny = (...codes: string[]) => codes.some((c) => perms.has(c as any));

    if (type === 'sales' || type === 'sales-register') {
      if (!hasAny(PERMISSIONS.REPORTS_SALES, PERMISSIONS.REPORTS_FINANCE)) {
        throw new ForbiddenException('You do not have permission to view sales reports.');
      }
      return;
    }
    if (type === 'payments') {
      if (!hasAny(PERMISSIONS.REPORTS_FINANCE, PERMISSIONS.REPORTS_SALES)) {
        throw new ForbiddenException('You do not have permission to view payment collection reports.');
      }
      return;
    }
    if (type === 'inward-outward' || type === 'inventory') {
      if (!hasAny(PERMISSIONS.REPORTS_INVENTORY, PERMISSIONS.REPORTS_SALES, PERMISSIONS.REPORTS_FINANCE)) {
        throw new ForbiddenException('You do not have permission to view inventory reports.');
      }
      return;
    }
    if (type === 'manufacturing') {
      if (!hasAny(PERMISSIONS.REPORTS_MANUFACTURING, PERMISSIONS.REPORTS_INVENTORY, PERMISSIONS.REPORTS_SALES)) {
        throw new ForbiddenException('You do not have permission to view manufacturing reports.');
      }
      return;
    }
    if (type === 'scrap') {
      if (!hasAny(PERMISSIONS.REPORTS_SCRAP, PERMISSIONS.REPORTS_INVENTORY, PERMISSIONS.REPORTS_SALES)) {
        throw new ForbiddenException('You do not have permission to view scrap reports.');
      }
      return;
    }
    if (!hasAny(PERMISSIONS.REPORTS_SALES, PERMISSIONS.REPORTS_FINANCE, PERMISSIONS.REPORTS_INVENTORY)) {
      throw new ForbiddenException('You do not have permission to access reports.');
    }
  }

  @Get('search')
  globalSearch(@Query('q') q: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.reportsService.globalSearch(q, actor);
  }

  @Get('sales-register')
  @RequirePermissions(PERMISSIONS.INVOICES_READ)
  getSalesRegister(
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('search') search?: string,
  ) {
    return this.reportsService.getSalesRegister(dateFrom, dateTo, search);
  }

  @Get(':type')
  getReport(
    @Param('type') type: string,
    @Query('dateFrom') dateFrom: string | undefined,
    @Query('dateTo') dateTo: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    this.assertReportPermission(type, actor);
    return this.reportsService.getReportData(type, dateFrom, dateTo);
  }

  @Get(':type/export')
  async exportReport(
    @Param('type') type: string,
    @Query('format') format = 'csv',
    @Query('dateFrom') dateFrom: string | undefined,
    @Query('dateTo') dateTo: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Res() res: Response,
  ) {
    this.assertReportPermission(type, actor);
    if (format === 'xlsx') {
      const buf = await this.reportsService.exportExcel(type, dateFrom, dateTo);
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.xlsx"`);
      return res.send(buf);
    }
    if (format === 'pdf') {
      const buf = await this.reportsService.exportPdf(type, dateFrom, dateTo);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${type}-report.pdf"`);
      return res.send(buf);
    }
    const csv = await this.reportsService.exportCsv(type, dateFrom, dateTo);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${type}-report.csv"`);
    return res.send(csv);
  }
}
