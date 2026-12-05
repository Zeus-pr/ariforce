import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Id } from '@ariforce/contracts';
import * as z from 'zod';
import { CurrentPrincipal, RequirePermissions } from '../auth/decorators';
import type { Principal } from '../auth/principal';
import { ZodPipe } from '../common/zod.pipe';
import { DivisionBooksService } from './division-books.service';

const Named = z.object({
  code: z.string().trim().min(1).max(32),
  name: z.string().trim().min(1).max(120),
});
const NameOnly = z.object({ name: z.string().trim().min(1).max(120) });
const Grant = z.object({ userId: Id });
const Transfer = z.object({ userId: Id, toDivisionId: Id, managerId: Id });
const MoveProduct = z.object({ productId: Id, toDivisionId: Id });
const Cover = z.object({ divisionId: Id, territoryId: Id });
const Uncover = z.object({ divisionId: Id });
const StockistLink = z.object({ stockistId: Id, divisionId: Id });

@Controller({ path: 'division-books', version: '1' })
export class DivisionBooksController {
  constructor(private readonly svc: DivisionBooksService) {}

  @Get()
  @RequirePermissions('users:write')
  list(@CurrentPrincipal() p: Principal) {
    return this.svc.list(p);
  }

  @Get('roster')
  @RequirePermissions('users:write')
  roster(@CurrentPrincipal() p: Principal) {
    return this.svc.roster(p);
  }

  @Get(':id')
  @RequirePermissions('users:write')
  book(@CurrentPrincipal() p: Principal, @Param('id', new ZodPipe(Id)) id: string) {
    return this.svc.book(p, id);
  }

  @Post('adopt')
  @HttpCode(200)
  @RequirePermissions('users:write')
  adopt(@CurrentPrincipal() p: Principal, @Body(new ZodPipe(Named)) b: z.infer<typeof Named>) {
    return this.svc.adopt(p, b.code, b.name);
  }

  @Post()
  @HttpCode(200)
  @RequirePermissions('users:write')
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(NameOnly)) b: z.infer<typeof NameOnly>,
  ) {
    return this.svc.create(p, b.name);
  }

  @Post(':id/rename')
  @HttpCode(200)
  @RequirePermissions('users:write')
  rename(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(NameOnly)) b: z.infer<typeof NameOnly>,
  ) {
    return this.svc.rename(p, id, b.name);
  }

  @Post(':id/grant')
  @HttpCode(200)
  @RequirePermissions('users:write')
  grant(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(Grant)) b: z.infer<typeof Grant>,
  ) {
    return this.svc.grant(p, id, b.userId);
  }

  @Post('place-person')
  @HttpCode(200)
  @RequirePermissions('users:write')
  place(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(Transfer)) b: z.infer<typeof Transfer>,
  ) {
    return this.svc.placePerson(p, b.userId, b.toDivisionId, b.managerId);
  }

  @Post('transfer-person')
  @HttpCode(200)
  @RequirePermissions('users:write')
  transfer(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(Transfer)) b: z.infer<typeof Transfer>,
  ) {
    return this.svc.transferPerson(p, b.userId, b.toDivisionId, b.managerId);
  }

  @Post('move-product')
  @HttpCode(200)
  @RequirePermissions('users:write')
  move(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(MoveProduct)) b: z.infer<typeof MoveProduct>,
  ) {
    return this.svc.moveProduct(p, b.productId, b.toDivisionId);
  }

  @Post('doctors/:id/cover')
  @HttpCode(200)
  @RequirePermissions('masters:write')
  coverDoctor(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(Cover)) b: z.infer<typeof Cover>,
  ) {
    return this.svc.coverDoctor(p, id, b.divisionId, b.territoryId);
  }

  @Post('doctors/:id/uncover')
  @HttpCode(200)
  @RequirePermissions('masters:write')
  uncoverDoctor(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(Uncover)) b: z.infer<typeof Uncover>,
  ) {
    return this.svc.uncoverDoctor(p, id, b.divisionId);
  }

  @Post('chemists/:id/cover')
  @HttpCode(200)
  @RequirePermissions('masters:write')
  coverChemist(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(Cover)) b: z.infer<typeof Cover>,
  ) {
    return this.svc.coverChemist(p, id, b.divisionId, b.territoryId);
  }

  @Post('chemists/:id/uncover')
  @HttpCode(200)
  @RequirePermissions('masters:write')
  uncoverChemist(
    @CurrentPrincipal() p: Principal,
    @Param('id', new ZodPipe(Id)) id: string,
    @Body(new ZodPipe(Uncover)) b: z.infer<typeof Uncover>,
  ) {
    return this.svc.uncoverChemist(p, id, b.divisionId);
  }

  @Post('stockists/link')
  @HttpCode(200)
  @RequirePermissions('users:write')
  link(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(StockistLink)) b: z.infer<typeof StockistLink>,
  ) {
    return this.svc.linkStockist(p, b.stockistId, b.divisionId);
  }

  @Post('stockists/unlink')
  @HttpCode(200)
  @RequirePermissions('users:write')
  unlink(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodPipe(StockistLink)) b: z.infer<typeof StockistLink>,
  ) {
    return this.svc.unlinkStockist(p, b.stockistId, b.divisionId);
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermissions('users:write')
  close(@CurrentPrincipal() p: Principal, @Param('id', new ZodPipe(Id)) id: string) {
    return this.svc.close(p, id);
  }

  @Post(':id/reopen')
  @HttpCode(200)
  @RequirePermissions('users:write')
  reopen(@CurrentPrincipal() p: Principal, @Param('id', new ZodPipe(Id)) id: string) {
    return this.svc.reopen(p, id);
  }

  @Post(':id/delete')
  @HttpCode(200)
  @RequirePermissions('users:write')
  remove(@CurrentPrincipal() p: Principal, @Param('id', new ZodPipe(Id)) id: string) {
    return this.svc.remove(p, id);
  }
}
