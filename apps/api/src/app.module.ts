import { NotificationsModule } from './notifications/notifications.module';
import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { DbModule } from './db/db.module';
import { FilesModule } from './files/files.module';
import { HealthController } from './health/health.controller';
import { WorkTypesCheck } from './health/work-types.check';
import { DcrModule } from './dcr/dcr.module';
import { KpisModule } from './kpis/kpis.module';
import { FieldModule } from './field/field.module';
import { MastersModule } from './masters/masters.module';
import { PlansModule } from './plans/plans.module';
import { TeamModule } from './team/team.module';
import { ExpensesModule } from './expenses/expenses.module';
import { LeaveModule } from './leave/leave.module';
import { AllowancesModule } from './allowances/allowances.module';
import { SalesModule } from './sales/sales.module';
import { SfcModule } from './sfc/sfc.module';
import { StockStatementsModule } from './stock-statements/stock-statements.module';
import { AuditLogModule } from './audit/audit-log.module';
import { ExceptionsModule } from './exceptions/exceptions.module';
import { HomeModule } from './home/home.module';
import { ProductPricesModule } from './product-prices/product-prices.module';
import { PayslipModule } from './payslip/payslip.module';
import { BotModule } from './bot/bot.module';
import { ReportsModule } from './reports/reports.module';
import { DivisionBooksModule } from './divisions/division-books.module';
import { MeController } from './me/me.controller';
import { OpenApiController } from './openapi/openapi.controller';

@Module({
  imports: [
    DbModule,
    NotificationsModule,
    AuthModule,
    FilesModule,
    MastersModule,
    FieldModule,
    PlansModule,
    DcrModule,
    KpisModule,
    ExpensesModule,
    LeaveModule,
    TeamModule,
    ExceptionsModule,
    HomeModule,
    ProductPricesModule,
    PayslipModule,
    AllowancesModule,
    SalesModule,
    SfcModule,
    StockStatementsModule,
    AuditLogModule,
    BotModule,
    ReportsModule,
    DivisionBooksModule,
  ],
  controllers: [HealthController, OpenApiController, MeController],
  providers: [WorkTypesCheck],
})
export class AppModule {}
