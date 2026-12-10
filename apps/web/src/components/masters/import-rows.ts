import { MASTERS, normHeader, type FieldDef, type MasterKind } from './config';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ImportPlace = {
  id: string;
  name: string;
  code?: string | null;
  level: string;
  parentId?: string | null;
};

export type ImportNamed = { id: string; name: string; code?: string | null };

/** The lookup lists the import wizard already loaded. */
export type ImportLookups = {
  territories: ImportPlace[];
  specialties: ImportNamed[];
  categories: ImportNamed[];
};

export type CheckedRow = {
  line: number;
  ok: boolean;
  errors: string[];
  body: Record<string, unknown>;
};

function hits<T extends ImportNamed>(list: T[], raw: string) {
  const key = normHeader(raw);
  return list.filter(
    (row) => normHeader(row.name) === key || (row.code ? normHeader(row.code) === key : false),
  );
}

function one(list: ImportNamed[], raw: string, label: string, errors: string[]) {
  const found = hits(list, raw);
  if (found.length === 1) return found[0]!.id;
  errors.push(
    found.length ? `${label} “${raw}” matches more than one` : `${label} “${raw}” not found`,
  );
  return null;
}

/**
 * Turn sheet cells into create bodies. Headquarters and territories are names or codes,
 * matched to ids. A territory is only accepted under the headquarters on that row.
 */
export function checkRows(
  kind: MasterKind,
  rows: string[][],
  mapping: Record<string, number | null>,
  lk: ImportLookups,
): CheckedRow[] {
  const cfg = MASTERS[kind];
  return rows.map((cells, i) => {
    const errors: string[] = [];
    const body: Record<string, unknown> = { location: null };
    for (const f of cfg.fields) {
      const col = mapping[f.key];
      const raw = col == null ? '' : (cells[col] ?? '').trim();
      if (!raw) {
        body[f.key] = f.required ? '' : null;
        continue;
      }
      body[f.key] = lookup(f, raw, body, lk, errors);
    }
    const parsed = cfg.create.safeParse(body);
    if (!parsed.success)
      for (const issue of parsed.error.issues) {
        const f = cfg.fields.find((x) => x.key === issue.path[0]);
        const label = f?.label ?? String(issue.path[0]);
        const msg =
          f?.type === 'pincode'
            ? `${label} must be 6 digits`
            : issue.code === 'too_small' || body[f?.key ?? ''] === ''
              ? `${label} is required`
              : `${label}: ${issue.message}`;
        if (!errors.some((e) => e.startsWith(label))) errors.push(msg);
      }
    return { line: i + 2, ok: errors.length === 0, errors, body };
  });
}

function lookup(
  f: FieldDef,
  raw: string,
  body: Record<string, unknown>,
  lk: ImportLookups,
  errors: string[],
): unknown {
  if (f.type === 'pincode') return raw.replace(/\s/g, '');
  if (f.type === 'hq')
    return one(
      lk.territories.filter((t) => t.level === 'headquarter'),
      raw,
      f.label,
      errors,
    );
  if (f.type === 'town') {
    const hqId =
      typeof body.territoryId === 'string' && UUID.test(body.territoryId) ? body.territoryId : null;
    if (!hqId) {
      errors.push(`${f.label} “${raw}” is not under this HQ`);
      return null;
    }
    return one(
      lk.territories.filter((t) => t.level === 'territory' && t.parentId === hqId),
      raw,
      f.label,
      errors,
    );
  }
  if (f.type === 'territory') {
    const found = hits(lk.territories, raw);
    const hqs = found.filter((t) => t.level === 'headquarter');
    if (found.length === 1) return found[0]!.id;
    if (hqs.length === 1) return hqs[0]!.id;
    errors.push(
      found.length ? `${f.label} “${raw}” matches more than one` : `${f.label} “${raw}” not found`,
    );
    return null;
  }
  if (f.type === 'specialty') return one(lk.specialties, raw, f.label, errors);
  if (f.type === 'category') return one(lk.categories, raw, f.label, errors);
  return raw;
}
