import { Controller, Get, Query } from '@nestjs/common';
import { PERMISSIONS } from '@erp/shared';
import { RequirePermissions } from '../../common/decorators/auth.decorators';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('dashboard')
  @RequirePermissions(PERMISSIONS.DASHBOARD_ADMIN)
  getAdminDashboard(
    @Query('range') range?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.analyticsService.getAdminDashboard(range, dateFrom, dateTo);
  }

  @Get('inventory-dashboard')
  @RequirePermissions(PERMISSIONS.INVENTORY_READ)
  getInventoryDashboard(
    @Query('range') range?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.analyticsService.getInventoryAnalytics(range, dateFrom, dateTo);
  }

  @Get('finance-dashboard')
  @RequirePermissions(PERMISSIONS.REPORTS_FINANCE)
  getFinanceDashboard(
    @Query('range') range?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
  ) {
    return this.analyticsService.getAccountantAnalytics(range, dateFrom, dateTo);
  }
}
