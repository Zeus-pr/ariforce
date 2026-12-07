import { Controller, Get, Query, Res, StreamableFile } from '@nestjs/common';
import { PobListQuery } from '@ariforce/contracts';
import type { Response } from 'express';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import { PobService } from './pob.service';

@Controller({ path: 'pob', version: '1' })
export class PobController {
  constructor(private readonly pob: PobService) {}

  @Get()
  @RequirePermissions('field:read')
  list(@CurrentPrincipal() p: Principal, @Query(new ZodPipe(PobListQuery)) q: PobListQuery) {
    return this.pob.list(p, q);
  }

  @Get('excel')
  @RequirePermissions('field:read')
  async excel(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodPipe(PobListQuery.omit({ limit: true, cursor: true }))) q: PobListQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const buf = await this.pob.excel(p, q);
    res.setHeader(
      'content-type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('content-disposition', `attachment; filename="pob-${q.month}.xlsx"`);
    res.setHeader('cache-control', 'no-store');
    return new StreamableFile(buf);
  }
}
