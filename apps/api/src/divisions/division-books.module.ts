import { Module } from '@nestjs/common';
import { DivisionBooksController } from './division-books.controller';
import { DivisionBooksService } from './division-books.service';

@Module({
  controllers: [DivisionBooksController],
  providers: [DivisionBooksService],
})
export class DivisionBooksModule {}
