import { Module } from '@nestjs/common';
import { MasterExcelController } from './master-excel.controller';
import { MasterExcelService } from './master-excel.service';
import { PobController } from './pob.controller';
import { PobService } from './pob.service';
import { VisitBreakdownController } from './visit-breakdown.controller';
import { VisitBreakdownService } from './visit-breakdown.service';

@Module({
  controllers: [MasterExcelController, VisitBreakdownController, PobController],
  providers: [MasterExcelService, VisitBreakdownService, PobService],
})
export class ReportsModule {}
