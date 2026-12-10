import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MASTERS } from './config';
import { checkRows, type ImportLookups } from './import-rows';

const HQ = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const towns = ['SHYAMBAZAR', 'SINTHI', 'ESI', 'NAGARBAZAR', 'BELGHORIA'];
const lk: ImportLookups = {
  territories: [
    { id: HQ, name: 'Kolkata - Dunlop', code: 'DUN', level: 'headquarter', parentId: null },
    { id: OTHER, name: 'Kolkata - Other', code: 'OTH', level: 'headquarter', parentId: null },
    ...towns.map((name, i) => ({
      id: `33333333-3333-4333-8333-33333333333${i}`,
      name,
      code: name,
      level: 'territory',
      parentId: HQ,
    })),
    {
      id: '44444444-4444-4444-8444-444444444444',
      name: 'SHYAMBAZAR',
      code: 'SHY-OTHER',
      level: 'territory',
      parentId: OTHER,
    },
  ],
  specialties: [
    'General Practitioner',
    'Psychiatrist',
    'Rheumatologist',
    'Orthopedician',
    'Consultant Physician',
    'Neuro Physician',
  ].map((name, i) => ({ id: `55555555-5555-4555-8555-55555555555${i}`, name, code: name })),
  categories: [],
};

function mapping(kind: 'doctors' | 'chemists' | 'stockists', headers: string[]) {
  const out: Record<string, number | null> = {};
  for (const f of MASTERS[kind].fields) {
    const i = headers.findIndex((h) => h === f.label);
    out[f.key] = i >= 0 ? i : null;
  }
  return out;
}

describe('master import rows', () => {
  it('accepts the Kolkata Dunlop doctor sheet by HQ and territory name', () => {
    const text = readFileSync(
      '/Users/prajesh/.cursor/projects/Volumes-Prajesh-ext-512-ariforce-all-aorktrees/attachments/ff525cd3-ad3d-4e6d-8a30-8c33b5e3f901/ariforce-doctors-template__3_.csv',
      'utf8',
    );
    const [header, ...lines] = text.trim().split('\n');
    const headers = header!.split(',');
    const rows = lines.map((line) => splitCsv(line));
    const checked = checkRows('doctors', rows, mapping('doctors', headers), lk);
    const bad = checked.filter((row) => !row.ok);
    expect(bad.map((row) => [row.line, row.errors])).toEqual([]);
    expect(checked[0]?.body.territoryId).toBe(HQ);
    expect(checked[0]?.body.localTerritoryId).toBe('33333333-3333-4333-8333-333333333330');
    expect(checked.every((row) => !row.errors.some((e) => /uuid/i.test(e)))).toBe(true);
  });

  it('keeps a chemist territory under the named HQ', () => {
    const headers = ['Name', 'HQ', 'Territory'];
    const checked = checkRows(
      'chemists',
      [['City Medical', 'Kolkata - Dunlop', 'SHYAMBAZAR']],
      mapping('chemists', headers),
      lk,
    );
    expect(checked[0]?.ok).toBe(true);
    expect(checked[0]?.body.territoryId).toBe(HQ);
    expect(checked[0]?.body.localTerritoryId).toBe('33333333-3333-4333-8333-333333333330');
  });

  it('does not borrow a same-named territory from another HQ', () => {
    const headers = ['Name', 'HQ', 'Territory'];
    const checked = checkRows(
      'doctors',
      [['Someone', 'Kolkata - Other', 'SINTHI']],
      mapping('doctors', headers),
      lk,
    );
    expect(checked[0]?.ok).toBe(false);
    expect(checked[0]!.errors.join(' ')).toMatch(/SINTHI/);
    expect(checked[0]!.errors.some((e) => /uuid/i.test(e))).toBe(false);
  });

  it('resolves a stockist headquarters by name', () => {
    const headers = ['Name', 'Territory'];
    const checked = checkRows(
      'stockists',
      [['Dunlop Depot', 'Kolkata - Dunlop']],
      mapping('stockists', headers),
      lk,
    );
    expect(checked[0]?.ok).toBe(true);
    expect(checked[0]?.body.territoryId).toBe(HQ);
  });
});

function splitCsv(line: string) {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      cells.push(cell);
      cell = '';
    } else cell += ch;
  }
  cells.push(cell);
  return cells;
}
