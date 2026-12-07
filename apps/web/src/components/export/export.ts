'use client';

/**
 * Client-side export of the current view. Libraries load only on click.
 * xlsx: write-excel-file (MIT, universal build -> Blob). PDF: jsPDF + jspdf-autotable (MIT).
 */
export type ExportCol = {
  header: string;
  width?: number;
  align?: 'left' | 'right';
  /** Groups columns under a coloured bar, as on the team and visit workbooks. */
  band?: string;
};
export type ExportCell = string | number | null;
export type ExportSpec = {
  title: string;
  /** Lines under the title: scope, period, notes. */
  meta: string[];
  columns: ExportCol[];
  rows: ExportCell[][];
  fileName: string;
};

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type ExportSheet = Omit<ExportSpec, 'fileName'> & { sheet: string };

const NAVY = '#1B3A4B';
const SAND = '#F4EFE6';
const WHITE = '#FFFFFF';
const INK = '#1B3A4B';
const MUTED = '#5C6B73';
const LINE = '#D9D3C7';
const GOLD = '#F3E6C8';
const GREEN = '#E5F2E9';
const AMBER = '#F8EBD4';
const ROSE = '#F8E4E4';

const BAND: Record<string, { bar: string; head: string }> = {
  Who: { bar: NAVY, head: '#E7EEF2' },
  Primary: { bar: '#1F4E79', head: '#E6F0F8' },
  Secondary: { bar: '#1F6F6A', head: '#E5F4F2' },
  'Last year': { bar: '#8A6A2F', head: GOLD },
  Targets: { bar: '#8A6A2F', head: GOLD },
};

type SheetCell = Record<string, unknown> | null;

function painted(extra: Record<string, unknown>): SheetCell {
  return {
    fontFamily: 'Calibri',
    fontSize: 11,
    alignVertical: 'center',
    borderColor: LINE,
    borderStyle: 'thin',
    ...extra,
  };
}

function achievement(value: number) {
  if (value >= 100) return GREEN;
  if (value >= 80) return AMBER;
  return ROSE;
}

/** Several sheets in one workbook, in the same colours as the team and visit workbooks. */
export async function exportXlsxSheets(fileName: string, sheets: ExportSheet[]) {
  const { default: writeXlsxFile } = await import('write-excel-file/universal');
  const data = sheets.map((spec) => {
    const width = spec.columns.length;
    const pad = (cells: SheetCell[]) => [
      ...cells,
      ...Array(Math.max(0, width - cells.length)).fill(null),
    ];
    const banded = spec.columns.some((col) => col.band);
    const bands = banded
      ? spec.columns.map((col, i) => {
          const name = col.band ?? 'Who';
          const tone = BAND[name] ?? BAND.Who!;
          const start = i === 0 || spec.columns[i - 1]?.band !== col.band;
          return painted({
            value: start ? name : '',
            fontWeight: 'bold',
            color: WHITE,
            backgroundColor: tone.bar,
            height: 18,
          });
        })
      : null;
    const header = spec.columns.map((col) => {
      const tone = BAND[col.band ?? 'Who'] ?? BAND.Who!;
      return painted({
        value: col.header,
        fontWeight: 'bold',
        color: banded ? INK : WHITE,
        backgroundColor: banded ? tone.head : NAVY,
        align: 'center',
        height: 32,
        wrap: true,
        alignVertical: 'bottom',
      });
    });
    const body = spec.rows.map((row, rowIndex) =>
      row.map((value, i) => {
        const col = spec.columns[i];
        const percent = !!col?.header.includes('%');
        const money = col?.align === 'right' && !percent;
        const numeric = typeof value === 'number';
        const base = rowIndex % 2 ? SAND : WHITE;
        return painted({
          value: numeric ? value : (value ?? ''),
          type: numeric ? Number : String,
          align: col?.align ?? 'left',
          ...(numeric && percent ? { format: '0.0"%"' } : {}),
          ...(numeric && money ? { format: '"₹"#,##0' } : {}),
          backgroundColor: percent && numeric ? achievement(value) : base,
          color: INK,
          height: 18,
        });
      }),
    );
    const total = spec.rows.length
      ? spec.columns.map((col, i) => {
          const percent = col.header.includes('%');
          const money = col.align === 'right' && !percent;
          const sum = money
            ? spec.rows.reduce((n, row) => n + (typeof row[i] === 'number' ? row[i] : 0), 0)
            : null;
          const numeric = typeof sum === 'number';
          return painted({
            value: i === 0 ? 'Total' : numeric ? sum : '',
            type: i === 0 || !numeric ? String : Number,
            fontWeight: 'bold',
            align: i === 0 ? 'left' : (col.align ?? 'left'),
            ...(numeric && i !== 0 ? { format: '"₹"#,##0' } : {}),
            backgroundColor: GOLD,
            color: INK,
            height: 22,
          });
        })
      : null;
    return [
      pad([
        painted({
          value: spec.title,
          fontWeight: 'bold',
          fontSize: 18,
          color: NAVY,
          height: 28,
          columnSpan: width,
          borderStyle: undefined,
          borderColor: undefined,
        }),
      ]),
      ...spec.meta.map((line) =>
        pad([
          painted({
            value: line,
            color: MUTED,
            height: 18,
            columnSpan: width,
            borderStyle: undefined,
            borderColor: undefined,
          }),
        ]),
      ),
      pad([painted({ value: '', height: 8, borderStyle: undefined, borderColor: undefined })]),
      ...(bands ? [bands] : []),
      header,
      ...body,
      ...(total ? [total] : []),
    ];
  });
  const blob = await writeXlsxFile(
    sheets.map((spec, i) => ({
      data: data[i],
      sheet: spec.sheet,
      showGridLines: false,
      orientation: 'landscape',
      stickyRowsCount: spec.meta.length + 3 + (spec.columns.some((col) => col.band) ? 1 : 0),
      columns: spec.columns.map((c) => ({ width: c.width ?? 16 })),
    })) as never,
  ).toBlob();
  save(blob, `${fileName}.xlsx`);
}

export async function exportXlsx(spec: ExportSpec) {
  const { default: writeXlsxFile } = await import('write-excel-file/universal');
  const width = spec.columns.length;
  const pad = (cells: object[]) => [
    ...cells,
    ...Array(Math.max(0, width - cells.length)).fill(null),
  ];
  const data = [
    pad([{ value: spec.title, fontWeight: 'bold', fontSize: 14 }]),
    ...spec.meta.map((m) => pad([{ value: m, color: '#666666' }])),
    pad([]),
    spec.columns.map((c) => ({
      value: c.header,
      fontWeight: 'bold',
      align: c.align ?? 'left',
      bottomBorderStyle: 'thin',
    })),
    ...spec.rows.map((r) =>
      r.map((v, i) =>
        v === null
          ? null
          : {
              value: v,
              type: typeof v === 'number' ? Number : String,
              align: spec.columns[i]?.align ?? 'left',
            },
      ),
    ),
  ];
  const blob = await writeXlsxFile(
    data as never,
    { columns: spec.columns.map((c) => ({ width: c.width ?? 16 })) } as never,
  ).toBlob();
  save(blob, `${spec.fileName}.xlsx`);
}

const A4_LANDSCAPE_W = 841.89;
const A4_H = 595.28;
const PDF_MARGIN_X = 32;

function pdfColumnWidths(
  doc: {
    setFont: (family: string, style: string) => unknown;
    setFontSize: (size: number) => unknown;
    getTextWidth: (text: string) => number;
  },
  spec: ExportSpec,
) {
  doc.setFontSize(9);
  return spec.columns.map((col, i) => {
    doc.setFont('helvetica', 'bold');
    const header = doc.getTextWidth(col.header) + 16;
    doc.setFont('helvetica', 'normal');
    let content = 0;
    for (const row of spec.rows) {
      const v = row[i];
      if (v == null || v === '') continue;
      const s = typeof v === 'number' ? v.toLocaleString('en-IN') : String(v);
      content = Math.max(content, doc.getTextWidth(s));
    }
    return Math.max(header, Math.min(content + 16, 160));
  });
}

export async function exportPdf(spec: ExportSpec) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const probe = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
  const widths = pdfColumnWidths(probe, spec);
  const needed = widths.reduce((sum, w) => sum + w, 0) + PDF_MARGIN_X * 2;
  const wide = needed > A4_LANDSCAPE_W;
  const doc = new jsPDF({
    orientation: wide || spec.columns.length > 6 ? 'landscape' : 'portrait',
    unit: 'pt',
    format: wide ? [needed, A4_H] : 'a4',
  });
  if (wide) doc.setDisplayMode('fullheight', 'continuous');
  const x = PDF_MARGIN_X;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(spec.title, x, 48);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100);
  spec.meta.forEach((m, i) => doc.text(m, x, 66 + i * 12));
  autoTable(doc, {
    startY: 76 + spec.meta.length * 12,
    margin: { top: 36, right: PDF_MARGIN_X, bottom: 28, left: PDF_MARGIN_X },
    head: [spec.columns.map((c) => c.header)],
    body: spec.rows.map((r) =>
      r.map((v) => (v === null ? '—' : typeof v === 'number' ? v.toLocaleString('en-IN') : v)),
    ),
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 5,
      textColor: 30,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [245, 245, 245],
      textColor: 30,
      fontStyle: 'bold',
      overflow: 'linebreak',
    },
    columnStyles: Object.fromEntries(
      spec.columns.map((c, i) => [
        i,
        { halign: c.align ?? 'left', ...(wide ? { cellWidth: widths[i] } : {}) },
      ]),
    ),
    tableWidth: wide ? widths.reduce((sum, w) => sum + w, 0) : 'auto',
    theme: 'grid',
  });
  save(doc.output('blob'), `${spec.fileName}.pdf`);
}
