import ExcelJS from 'exceljs';
import type { PobLineView, PobTotals } from '@ariforce/contracts';
import { sheetTab } from './master-layout';

const NAVY = 'FF1B3A4B';
const SAND = 'FFF4EFE6';
const GOLD = 'FFF3E6C8';
const INK = 'FF1B3A4B';
const MUTED = 'FF5C6B73';
const WHITE = 'FFFFFFFF';
const LINE = 'FFD9D3C7';
const ORDER = 'FF1F6F6A';
const ORDER_HEAD = 'FFE5F4F2';

const WHO = [
  { header: 'Date', width: 14 },
  { header: 'Outlet', width: 28 },
  { header: 'Kind', width: 12 },
  { header: 'Booked by', width: 22 },
  { header: 'Territory', width: 18 },
  { header: 'Report', width: 14 },
];
const ORDER_COLS = [
  { header: 'Product', width: 28 },
  { header: 'Qty', width: 10 },
  { header: 'Stockist', width: 24 },
  { header: 'Value', width: 14 },
];
const LAST = WHO.length + ORDER_COLS.length;

export type PobFile = {
  company: string;
  preparedFor: string;
  monthLabel: string;
  generatedAt: string;
  totals: PobTotals;
  capped: boolean;
  lines: PobLineView[];
};

function fill(argb: string): ExcelJS.Fill {
  return { type: 'pattern', pattern: 'solid', fgColor: { argb } };
}

function paint(cell: ExcelJS.Cell, argb: string, color = INK, bold = false) {
  cell.fill = fill(argb);
  cell.font = { name: 'Calibri', size: 11, color: { argb: color }, bold };
  cell.alignment = { vertical: 'middle', wrapText: true };
  cell.border = {
    top: { style: 'thin', color: { argb: LINE } },
    left: { style: 'thin', color: { argb: LINE } },
    bottom: { style: 'thin', color: { argb: LINE } },
    right: { style: 'thin', color: { argb: LINE } },
  };
}

function statusWord(status: PobLineView['dcrStatus']) {
  if (status === 'draft') return 'Draft';
  if (status === 'submitted') return 'Submitted';
  return 'Approved';
}

function kindWord(kind: PobLineView['outletKind']) {
  return kind === 'chemist' ? 'Chemist' : 'Stockist';
}

function writeHq(
  wb: ExcelJS.Workbook,
  file: PobFile,
  name: string,
  lines: PobLineView[],
  tab: string,
) {
  const ws = wb.addWorksheet(tab, {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: false }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  ws.pageSetup.printTitlesRow = '1:4';
  ws.columns = [...WHO, ...ORDER_COLS].map((col) => ({ width: col.width }));
  ws.mergeCells(1, 1, 1, LAST);
  ws.getCell(1, 1).value = name;
  ws.getCell(1, 1).font = { name: 'Calibri', size: 18, bold: true, color: { argb: NAVY } };
  ws.getRow(1).height = 28;
  ws.mergeCells(2, 1, 2, LAST);
  ws.getCell(2, 1).value = `${file.company}  ·  ${file.monthLabel}  ·  Orders booked`;
  ws.getCell(2, 1).font = { name: 'Calibri', size: 11, color: { argb: MUTED } };
  ws.getRow(2).height = 18;

  const band = ws.getRow(3);
  band.height = 18;
  ws.mergeCells(3, 1, 3, WHO.length);
  ws.mergeCells(3, WHO.length + 1, 3, LAST);
  band.getCell(1).value = 'Visit';
  paint(band.getCell(1), NAVY, WHITE, true);
  for (let c = 2; c <= WHO.length; c++) paint(band.getCell(c), NAVY, WHITE, true);
  band.getCell(WHO.length + 1).value = 'Order';
  paint(band.getCell(WHO.length + 1), ORDER, WHITE, true);
  for (let c = WHO.length + 2; c <= LAST; c++) paint(band.getCell(c), ORDER, WHITE, true);

  const head = ws.getRow(4);
  head.height = 32;
  [...WHO, ...ORDER_COLS].forEach((col, i) => {
    const cell = head.getCell(i + 1);
    cell.value = col.header;
    paint(cell, i < WHO.length ? SAND : ORDER_HEAD, INK, true);
    cell.alignment = { vertical: 'bottom', horizontal: 'center', wrapText: true };
  });

  lines.forEach((line, i) => {
    const row = ws.getRow(5 + i);
    row.height = 18;
    const base = i % 2 ? SAND : WHITE;
    const values: (string | number | null)[] = [
      line.date,
      line.outletName,
      kindWord(line.outletKind),
      line.userName,
      line.territoryName ?? '',
      statusWord(line.dcrStatus),
      line.productName,
      line.quantity,
      line.stockistName ?? '',
      line.value,
    ];
    values.forEach((value, c) => {
      const cell = row.getCell(c + 1);
      cell.value = value ?? '';
      if (c === 7) cell.numFmt = '#,##0';
      if (c === 9 && typeof value === 'number') cell.numFmt = '"₹"#,##0.00';
      paint(cell, base, INK, false);
      if (c === 7 || c === 9) cell.alignment = { vertical: 'middle', horizontal: 'right' };
    });
  });

  const total = ws.getRow(5 + lines.length);
  total.height = 22;
  const qty = lines.reduce((n, line) => n + line.quantity, 0);
  const value = lines.reduce((n, line) => n + (line.value ?? 0), 0);
  total.getCell(1).value = 'Headquarters total';
  paint(total.getCell(1), GOLD, INK, true);
  for (let c = 2; c <= LAST; c++) paint(total.getCell(c), GOLD, INK, true);
  total.getCell(8).value = qty;
  total.getCell(8).numFmt = '#,##0';
  total.getCell(8).alignment = { vertical: 'middle', horizontal: 'right' };
  total.getCell(10).value = value;
  total.getCell(10).numFmt = '"₹"#,##0.00';
  total.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };
}

function writeCover(
  wb: ExcelJS.Workbook,
  file: PobFile,
  groups: Map<string, PobLineView[]>,
  tabs: Map<string, string>,
) {
  const ws = wb.addWorksheet('Cover', { views: [{ showGridLines: false }] });
  ws.columns = [
    { width: 36 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
    { width: 12 },
  ];
  ws.mergeCells('A1:F1');
  ws.getCell('A1').value = 'Master POB';
  ws.getCell('A1').font = { name: 'Calibri', size: 22, bold: true, color: { argb: NAVY } };
  ws.getRow(1).height = 32;
  ws.getCell('A2').value = file.company;
  ws.getCell('A2').font = { name: 'Calibri', size: 14, color: { argb: INK } };
  ws.getCell('A3').value =
    `${file.monthLabel}  ·  Prepared for ${file.preparedFor}  ·  ${file.generatedAt}`;
  ws.getCell('A3').font = { name: 'Calibri', size: 11, color: { argb: MUTED } };
  ws.mergeCells('A5:F5');
  ws.getCell('A5').value = file.capped
    ? 'This workbook stops at 20,000 lines. Narrow the month or a headquarters for the rest. Value is quantity times price to stockist.'
    : 'Each headquarters is its own sheet. A row is one product booked on one chemist or stockist visit. Value is quantity times price to stockist.';
  ws.getCell('A5').alignment = { wrapText: true };
  ws.getCell('A5').font = { name: 'Calibri', size: 11, color: { argb: INK } };
  ws.getRow(5).height = 32;

  ['Headquarters', 'Orders', 'Lines', 'Qty', 'Value', 'Open'].forEach((header, i) => {
    const cell = ws.getCell(7, i + 1);
    cell.value = header;
    paint(cell, NAVY, WHITE, true);
  });
  const total = ws.getRow(8);
  total.getCell(1).value = 'All headquarters';
  paint(total.getCell(1), GOLD, INK, true);
  [file.totals.orders, file.totals.lines, file.totals.quantity, file.totals.value].forEach(
    (value, i) => {
      const cell = total.getCell(i + 2);
      cell.value = value;
      cell.numFmt = i === 3 ? '"₹"#,##0.00' : '#,##0';
      paint(cell, GOLD, INK, true);
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    },
  );
  paint(total.getCell(6), GOLD, INK, true);

  [...groups.entries()].forEach(([name, lines], i) => {
    const row = ws.getRow(9 + i);
    const orders = new Set(lines.map((line) => `${line.dcrId}:${line.outletId}:${line.date}`)).size;
    const qty = lines.reduce((n, line) => n + line.quantity, 0);
    const value = lines.reduce((n, line) => n + (line.value ?? 0), 0);
    [name, orders, lines.length, qty, value].forEach((value, c) => {
      const cell = row.getCell(c + 1);
      cell.value = value;
      if (c > 0) cell.numFmt = c === 4 ? '"₹"#,##0.00' : '#,##0';
      paint(cell, i % 2 ? SAND : WHITE, INK, false);
    });
    const open = row.getCell(6);
    const tab = tabs.get(name)!;
    open.value = { text: 'Open', hyperlink: `#'${tab.replace(/'/g, "''")}'!A1` };
    paint(open, i % 2 ? SAND : WHITE, ORDER, false);
    open.font = { name: 'Calibri', size: 11, color: { argb: ORDER }, underline: true };
  });
}

function writeDefinitions(wb: ExcelJS.Workbook) {
  const ws = wb.addWorksheet('Definitions', { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 22 }, { width: 100 }];
  const rows: [string, string][] = [
    ['Row', 'One product on one chemist or stockist visit.'],
    [
      'Value',
      'Quantity times the price to stockist saved with the line. Blank when that product had no price.',
    ],
    ['Stockist', 'The stockist the order was booked against. Blank when none was chosen.'],
    ['Report', 'Draft, submitted, or approved. A rejected report is not included.'],
    ['Orders', 'Visits that have at least one product line.'],
    ['Booked by', 'The person whose daily report recorded the order.'],
  ];
  ws.getCell('A1').value = 'How to read this workbook';
  ws.getCell('A1').font = { name: 'Calibri', size: 16, bold: true, color: { argb: NAVY } };
  rows.forEach((pair, i) => {
    const row = ws.getRow(i + 3);
    row.getCell(1).value = pair[0];
    row.getCell(2).value = pair[1];
    paint(row.getCell(1), SAND, INK, true);
    paint(row.getCell(2), WHITE, INK, false);
    row.getCell(2).alignment = { wrapText: true, vertical: 'middle' };
    row.height = 32;
  });
}

export async function pobXlsx(file: PobFile): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AriForce';
  wb.title = `Master POB ${file.monthLabel}`;
  const groups = new Map<string, PobLineView[]>();
  for (const line of file.lines) {
    const name = line.headquartersName || 'No headquarters';
    const list = groups.get(name) ?? [];
    list.push(line);
    groups.set(name, list);
  }
  const used = new Set<string>(['cover', 'definitions']);
  const tabs = new Map<string, string>();
  for (const name of groups.keys()) tabs.set(name, sheetTab(name, used));
  writeCover(wb, file, groups, tabs);
  for (const [name, lines] of groups) writeHq(wb, file, name, lines, tabs.get(name)!);
  writeDefinitions(wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
