import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import type { PobLineView } from '@ariforce/contracts';
import { pobXlsx } from './pob-xlsx';

const line = (over: Partial<PobLineView> = {}): PobLineView => ({
  id: '01930000-0000-7000-8000-000000000010',
  date: '2026-12-07',
  outletKind: 'chemist',
  outletId: '01930000-0000-7000-8000-000000000011',
  outletName: 'Amta Medical',
  productId: '01930000-0000-7000-8000-000000000012',
  productName: 'Escitalopram',
  quantity: 10,
  stockistId: null,
  stockistName: null,
  value: 1240,
  userId: '01930000-0000-7000-8000-000000000013',
  userName: 'Nitish Kumar Shaw',
  headquartersId: '01930000-0000-7000-8000-000000000014',
  headquartersName: 'Howrah',
  territoryName: 'Amta',
  dcrId: '01930000-0000-7000-8000-000000000015',
  dcrStatus: 'submitted',
  ...over,
});

describe('master POB workbook', () => {
  it('paints a cover and one sheet per headquarters', async () => {
    const buf = await pobXlsx({
      company: 'ARIGHNA PHARMA PVT. LTD.',
      preparedFor: 'Sayak Kar',
      monthLabel: 'December 2026',
      generatedAt: '7 Dec 2026',
      totals: { orders: 1, lines: 1, quantity: 10, value: 1240 },
      capped: false,
      lines: [line()],
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    expect(wb.getWorksheet('Cover')!.getCell('A1').value).toBe('Master POB');
    expect(wb.getWorksheet('Howrah')!.getCell('B5').value).toBe('Amta Medical');
    expect(wb.getWorksheet('Definitions')).toBeTruthy();
  });
});
