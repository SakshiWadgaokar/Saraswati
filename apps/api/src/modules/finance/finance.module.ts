import { Module } from '@nestjs/common';
import { SettingsModule } from '../settings/settings.module';
import { DealerLedgerService } from './dealer-ledger.service';
import { FinanceController } from './finance.controller';
import { FinanceService } from './finance.service';

@Module({
  imports: [SettingsModule],
  controllers: [FinanceController],
  providers: [FinanceService, DealerLedgerService],
  exports: [FinanceService, DealerLedgerService],
})
export class FinanceModule {}
