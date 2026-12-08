import { KPI_KEYS } from '@ariforce/contracts';

export interface BotTable {
  type: 'table';
  title: string;
  columns: string[];
  rows: string[][];
}

export interface ToolOutcome {
  model: unknown;
  block: BotTable | null;
}

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

interface ToolCall {
  id: string;
  function: { name: string; arguments: string };
}

export interface AssistantMsg {
  content: string | null;
  tool_calls?: ToolCall[];
}

export type ChatMsg =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

const ROUNDS = 4;
const NUM = /\d+(?:\.\d+)?/g;

/** A how-to does not need the larger model. A data question does. */
export function modelFor(message: string): 'grok-4.3' | 'grok-4.7' {
  if (/^how do i\b/i.test(message.trim())) return 'grok-4.3';
  return 'grok-4.7';
}

/** Sales live on the headquarters. The same name at territory level is not a second place. */
export function choosePlace<T extends { name: string; level: string }>(
  rows: T[],
  needle: string,
): T | null {
  const name = needle.trim().toLowerCase();
  const exact = rows.filter((row) => row.name.trim().toLowerCase() === name);
  const pool = exact.length ? exact : rows;
  const headquarters = pool.filter((row) => row.level === 'headquarter');
  if (headquarters.length === 1) return headquarters[0] ?? null;
  if (pool.length === 1) return pool[0] ?? null;
  return null;
}

const kpiEnum = [...KPI_KEYS];

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** Typos and short forms. "lst mnth" and "lastmonth" are still last month. */
export function hear(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\b(lst|las|lastt)\b/g, 'last')
    .replace(/\b(mnth|mont|mth)\b/g, 'month')
    .replace(/\b(ths|dis|currnt|curent)\b/g, 'this')
    .replace(/\b(qtr|quater|quart)\b/g, 'quarter')
    .replace(/\b(prv|prev)\b/g, 'previous')
    .replace(/\b(tm|teams)\b/g, 'team')
    .replace(/lastmonth/g, 'last month')
    .replace(/thismonth/g, 'this month')
    .replace(/\s+/g, ' ')
    .trim();
}

function monthIndex(word: string): number {
  if (word.length < 3) return -1;
  return MONTHS.findIndex((name) => {
    if (name.startsWith(word)) return true;
    return (
      word.length >= 4 && word.length <= name.length + 1 && word.slice(0, 3) === name.slice(0, 3)
    );
  });
}

/** YYYY-MM from a month name or "last month". A month after today is last year. */
export function monthArg(value: unknown, today: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  const s = hear(value);
  if (!s) return undefined;
  const exact = s.match(/^(\d{4})-(\d{2})$/);
  if (exact) return `${exact[1]}-${exact[2]}`;
  const year = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  if (s === 'this month' || s === 'current month') return `${year}-${pad(thisMonth)}`;
  if (s === 'last month' || s === 'previous month' || s === 'prior month') {
    const m = thisMonth === 1 ? 12 : thisMonth - 1;
    const y = thisMonth === 1 ? year - 1 : year;
    return `${y}-${pad(m)}`;
  }
  const named = s.match(/^([a-z]+)\s*(\d{4})?$/);
  if (!named) return undefined;
  const idx = monthIndex(named[1]!);
  if (idx < 0) return undefined;
  const month = idx + 1;
  const y = named[2] ? Number(named[2]) : month > thisMonth ? year - 1 : year;
  return `${y}-${pad(month)}`;
}

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function monthEnd(year: number, month: number) {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(last)}`;
}

/** A month, a calendar quarter, or the financial year (April–March), to date when it includes today. */
export function periodArg(
  value: unknown,
  today: string,
): { month?: string; from?: string; to?: string } {
  const s = hear(typeof value === 'string' ? value : '');
  const year = Number(today.slice(0, 4));
  const thisMonth = Number(today.slice(5, 7));
  const lastMonth = () => {
    const m = thisMonth === 1 ? 12 : thisMonth - 1;
    const y = thisMonth === 1 ? year - 1 : year;
    return { month: `${y}-${pad(m)}` };
  };
  if (/\blast month\b|\bprevious month\b|\bprior month\b/.test(s)) return lastMonth();
  if (/\blast quarter\b|\bprevious quarter\b/.test(s)) {
    const startM = Math.floor((thisMonth - 1) / 3) * 3 + 1;
    const endM = startM === 1 ? 12 : startM - 1;
    const endY = startM === 1 ? year - 1 : year;
    const qStart = endM <= 2 ? endM + 10 : endM - 2;
    const qYear = endM <= 2 ? endY - 1 : endY;
    return { from: `${qYear}-${pad(qStart)}-01`, to: monthEnd(endY, endM) };
  }
  if (/\bthis quarter\b|\bquarter\b|\bso far this quarter\b/.test(s)) {
    const startM = Math.floor((thisMonth - 1) / 3) * 3 + 1;
    return { from: `${year}-${pad(startM)}-01`, to: today };
  }
  if (/\bthis year\b|\bfinancial year\b|\bfy\b|\bso far this year\b/.test(s)) {
    const startYear = thisMonth >= 4 ? year : year - 1;
    return { from: `${startYear}-04-01`, to: today };
  }
  if (!s || /\bthis month\b|\bcurrent month\b|\bso far\b/.test(s))
    return { month: today.slice(0, 7) };
  for (const word of s.split(' ')) {
    const month = monthArg(word, today);
    if (month) return { month };
  }
  return {};
}

const period = {
  month: {
    type: 'string',
    description:
      'last month, this month, this quarter, last quarter, this year (April–March), a month name, or YYYY-MM. Omit for the current month.',
  },
  userId: { type: 'string', description: 'Id from list_team. Omit for the asker.' },
};

export function toolSpecs(director: boolean): ToolSpec[] {
  const rollup = director
    ? ['self', 'team', 'byUser', 'byTerritory', 'company']
    : ['self', 'team', 'byUser', 'byTerritory'];
  return [
    {
      name: 'scorecard',
      description:
        'How a team, a person, or a headquarters did. Use this for “how did we do”, last month, this month, a quarter, or a year. Returns each figure, its target, how many of how many, and the change versus the previous period. subject is team, me, a person’s name, or a place such as Suri.',
      parameters: {
        type: 'object',
        properties: {
          subject: {
            type: 'string',
            description: 'team, me, a person on the line, or a headquarters name',
          },
          period: period.month,
          focus: {
            type: 'string',
            enum: ['all', 'field', 'sales'],
            description: 'all unless they asked only about sales or only about field work',
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'attention',
      description:
        'What is waiting: approvals to decide, open exceptions, DCRs to review, and the asker’s own drafts. Use for “what needs attention” or “what is pending”.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
    {
      name: 'list_team',
      description:
        'Who is on this reporting line. Use this for names and roles, and to take a person id before a follow-up about that person. A headquarters such as Suri is not a person: use kpi_report with place. Never returns anyone outside the line.',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: 'Part of a person’s name' } },
        additionalProperties: false,
      },
    },
    {
      name: 'kpi_report',
      description:
        'Coverage, calls, DCR, tour-plan adherence, POB, and primary and secondary sales. Use this for “how are we doing”, a month, a quarter, or a headquarters. rollup team is the line total. byUser is one person at a time when they asked who is ahead or behind. place is a headquarters name, not a person. Do not use read_records for these figures.',
      parameters: {
        type: 'object',
        properties: {
          rollup: { type: 'string', enum: rollup },
          month: period.month,
          userId: period.userId,
          place: {
            type: 'string',
            description: 'Headquarters or territory name, such as Suri. Not a person’s name.',
          },
          kpis: { type: 'array', items: { type: 'string', enum: kpiEnum } },
        },
        additionalProperties: false,
      },
    },
    {
      name: 'read_records',
      description:
        'A named list this account can already open: doctors, chemists, stockists, dcrs, tour_plans, leave, leave_balances, expenses, approvals, stock_statements, exceptions, holidays, sfc. Not for coverage or sales — those are kpi_report. A 403 means it is not on their account.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: [
              'doctors',
              'chemists',
              'stockists',
              'dcrs',
              'tour_plans',
              'leave',
              'leave_balances',
              'expenses',
              'approvals',
              'stock_statements',
              'exceptions',
              'holidays',
              'sfc',
            ],
          },
          name: { type: 'string', description: 'Part of a doctor, chemist, or stockist name' },
          userId: period.userId,
          month: period.month,
        },
        additionalProperties: false,
      },
    },
    {
      name: 'product_kpis',
      description:
        'Which products were detailed, sampled, or booked as POB, for this line only. Not for company sales totals.',
      parameters: {
        type: 'object',
        properties: { month: period.month, userId: period.userId },
        additionalProperties: false,
      },
    },
  ];
}

/** A change, a sum, or a percent of two figures the tools already returned. */
export function numberIsAllowed(cited: string, allowed: Set<string>): boolean {
  if (allowed.has(cited)) return true;
  const value = Number(cited);
  if (!Number.isFinite(value)) return false;
  const nums = [...allowed].map(Number).filter((n) => Number.isFinite(n));
  const near = (n: number) => Math.abs(n - value) <= 0.05;
  for (let i = 0; i < nums.length; i += 1) {
    for (let j = 0; j < nums.length; j += 1) {
      if (i === j) continue;
      const a = nums[i]!;
      const b = nums[j]!;
      if (near(a - b) || near(a + b)) return true;
      if (b !== 0 && (near((a / b) * 100) || near(a / b))) return true;
    }
  }
  return false;
}

export interface ScoreMetric {
  kpi: string;
  value: number | null;
  target: number | null;
  numerator: number | null;
  denominator: number | null;
  unit: string;
}

export interface ScoreRow {
  label: string;
  metrics: ScoreMetric[];
}

/** The month before a YYYY-MM, or the same-length stretch before a from/to range. */
export function priorSpan(span: { month?: string; from?: string; to?: string }): {
  month?: string;
  from?: string;
  to?: string;
} | null {
  if (span.month && /^\d{4}-\d{2}$/.test(span.month)) {
    const year = Number(span.month.slice(0, 4));
    const month = Number(span.month.slice(5, 7));
    const prevMonth = month === 1 ? 12 : month - 1;
    const prevYear = month === 1 ? year - 1 : year;
    return { month: `${prevYear}-${pad(prevMonth)}` };
  }
  if (!span.from || !span.to) return null;
  const start = Date.parse(`${span.from}T00:00:00Z`);
  const end = Date.parse(`${span.to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const days = Math.round((end - start) / 86_400_000) + 1;
  const prevEnd = new Date(start - 86_400_000);
  const prevStart = new Date(prevEnd.getTime() - (days - 1) * 86_400_000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(prevStart), to: iso(prevEnd) };
}

function figureOf(value: number | null, unit: string): string | null {
  if (value === null) return null;
  return unit === 'percent' ? `${value}%` : String(value);
}

/** One line per figure, with the target and the move versus the previous period. */
export function scoreLines(
  rows: ScoreRow[],
  previous: ScoreRow[] | null,
  label: (kpi: string) => string,
): { who: string; figures: string[] }[] {
  const prior = new Map((previous ?? []).map((row) => [row.label, row]));
  return rows.slice(0, 8).map((row) => {
    const before = prior.get(row.label);
    const figures = row.metrics.map((metric) => {
      const name = label(metric.kpi);
      const now = figureOf(metric.value, metric.unit);
      if (!now) return `${name} is not in AriForce for this period`;
      const parts = [now];
      if (metric.numerator != null && metric.denominator != null)
        parts.push(`${metric.numerator} of ${metric.denominator}`);
      if (metric.target != null) parts.push(`target ${figureOf(metric.target, metric.unit)}`);
      let text = `${name}: ${parts.join(', ')}`;
      if (metric.target != null && metric.value != null)
        text += metric.value >= metric.target ? '. Ahead of target' : '. Behind target';
      const prev = before?.metrics.find((item) => item.kpi === metric.kpi);
      if (prev?.value != null && metric.value != null) {
        const change = Math.round((metric.value - prev.value) * 10) / 10;
        const from = figureOf(prev.value, prev.unit);
        if (change === 0) text += `; unchanged from ${from}`;
        else text += `; ${change < 0 ? 'down' : 'up'} ${Math.abs(change)} from ${from}`;
      }
      return text;
    });
    return { who: row.label, figures };
  });
}

/** The layout a person can scan: period, one bullet per figure, then who stands out. */
export function briefing(input: {
  period: string;
  comparedWith: string | null;
  lines: { who: string; figures: string[] }[];
  standouts: { measure: string; ahead: string[]; behind: string[] }[];
}): string {
  const head = input.comparedWith
    ? `**${input.period}**\nCompared with ${input.comparedWith}.`
    : `**${input.period}**`;
  const blocks = input.lines.map(
    (line) => `**${line.who}**\n${line.figures.map((figure) => `- ${figure}`).join('\n')}`,
  );
  const people = input.standouts
    .filter((item) => item.ahead.length > 0)
    .map(
      (item) =>
        `**${item.measure}**\nAhead: ${item.ahead.join(', ')}.\nBehind: ${item.behind.join(', ')}.`,
    );
  return [head, ...blocks, ...people].join('\n\n');
}

/** A collapsed paragraph is replaced by the briefing the tool already laid out. */
export function keepLayout(narrative: string, laidOut: string | null): string {
  if (!laidOut) return narrative;
  const lines = narrative.split('\n').filter((line) => line.trim());
  if (lines.length >= 3 && narrative.includes('- ')) return narrative;
  return laidOut;
}

/** Highest and lowest people on one measure. The team total is not a person. */
export function standouts(
  rows: ScoreRow[],
  kpi: string,
  label: (key: string) => string,
): { measure: string; ahead: string[]; behind: string[] } | null {
  const ranked = rows
    .map((row) => ({
      label: row.label,
      value: row.metrics.find((m) => m.kpi === kpi)?.value ?? null,
    }))
    .filter((row): row is { label: string; value: number } => row.value != null);
  if (ranked.length < 4) return null;
  const byValue = [...ranked].sort((a, b) => b.value - a.value);
  const name = label(kpi);
  const phrase = (row: { label: string; value: number }) => `${row.label} ${row.value}`;
  return {
    measure: name,
    ahead: byValue.slice(0, 3).map(phrase),
    behind: byValue.slice(-3).reverse().map(phrase),
  };
}

/** Drops a narrative that cites a number no tool and no knowledge text returned. */
export function guardNarrative(
  narrative: string,
  allowedText: string,
  hasBlock: boolean,
): { narrative: string; refused: boolean } {
  const allowed = new Set(allowedText.match(NUM) ?? []);
  const bad = (narrative.match(NUM) ?? []).filter((n) => !numberIsAllowed(n, allowed));
  const email = narrative.match(/[^\s@]+@[^\s@]+\.[^\s@]+/g) ?? [];
  if (email.some((address) => !allowedText.includes(address)))
    return { narrative: 'I can’t answer that from AriForce.', refused: true };
  if (bad.length === 0) return { narrative, refused: false };
  if (hasBlock) {
    const kept = narrative
      .split(/(?<=[.!?])\s+(?=[A-Z])/)
      .filter((sentence) => !(sentence.match(NUM) ?? []).some((n) => !allowed.has(n)));
    const text = kept.join(' ').trim();
    if (text) return { narrative: text, refused: false };
    return { narrative: 'The figures are in the table.', refused: false };
  }
  return { narrative: 'I can’t answer that from AriForce.', refused: true };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** A territory id is for the next tool call. It is not part of an answer. */
export function scrubIds(text: string): string {
  return text
    .replace(UUID, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([,.:;])/g, '$1')
    .trim();
}

/** The answer is sentences. A markdown table the model copied is dropped. */
export function proseOnly(text: string): string {
  return text
    .split('\n')
    .filter((line) => !line.trim().startsWith('|'))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function narrativeFrom(content: string | null): string {
  const raw = (content ?? '').trim();
  const fenced = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    const parsed = JSON.parse(fenced) as { narrative?: unknown };
    if (typeof parsed.narrative === 'string') return parsed.narrative.trim();
  } catch {
    // The model replied in prose. The number guard still applies.
  }
  return raw;
}

export async function runBot(input: {
  knowledge: string;
  scopeLine: string;
  message: string;
  history?: { role: 'user' | 'assistant'; content: string }[];
  specs: ToolSpec[];
  call: (name: string, args: unknown) => Promise<ToolOutcome>;
  complete: (messages: ChatMsg[], tools: ToolSpec[] | null) => Promise<AssistantMsg>;
}): Promise<{ narrative: string; blocks: BotTable[]; refused: boolean; toolNames: string[] }> {
  const prior = (input.history ?? [])
    .filter((turn) => turn.content.trim())
    .slice(-8)
    .map((turn) => ({ role: turn.role, content: turn.content.trim() }));
  const messages: ChatMsg[] = [
    {
      role: 'system',
      content: `${input.knowledge}\n\n${input.scopeLine}\n\nCall the one tool that holds the answer. scorecard for how the team, a person, or a place did in a month, quarter, or year — it already includes the previous period, so say the change. attention for what is waiting. kpi_report only when scorecard does not fit. product_kpis for products. list_team for who reports here. read_records only for a doctor, chemist, stockist, leave, expense, approval, or statement. The question may be misspelled, short, or mixed. Read the intent and call the tool with clean arguments. “hw team did lst mnth” is scorecard, subject team, period last month. Do not ask them to rewrite it. Earlier turns are this same chat: a follow-up such as “and last month?” keeps the same subject and changes only the period. When the tool returns a briefing, keep that layout: the period as a heading, one bullet per figure, then who is ahead and who is behind. You may add ahead or behind on a line. Do not merge the figures into one paragraph, and do not print a pipe table or an id. A how-to stays one short paragraph. A headquarters such as Suri is a place on kpi_report, not a person. If a tool says the record is outside the team or not on this account, say only that. Never invent a number or a name. Reply with only {"narrative":"..."}.`,
    },
    ...prior,
    { role: 'user', content: input.message },
  ];
  const blocks: BotTable[] = [];
  const toolNames: string[] = [];
  const allowed: string[] = [input.knowledge];
  let laidOut: string | null = null;

  let reply = await input.complete(messages, input.specs);
  for (let round = 0; round < ROUNDS && reply.tool_calls?.length; round += 1) {
    messages.push({ role: 'assistant', content: reply.content, tool_calls: reply.tool_calls });
    for (const call of reply.tool_calls) {
      toolNames.push(call.function.name);
      let args: unknown;
      try {
        args = call.function.arguments ? JSON.parse(call.function.arguments) : {};
      } catch {
        args = {};
      }
      const outcome = await input.call(call.function.name, args);
      if (outcome.model && typeof outcome.model === 'object' && 'briefing' in outcome.model) {
        const text = (outcome.model as { briefing?: unknown }).briefing;
        if (typeof text === 'string') laidOut = text;
      }
      const body = JSON.stringify(outcome.model).slice(0, 8_000);
      allowed.push(body);
      messages.push({ role: 'tool', tool_call_id: call.id, content: body });
    }
    reply = await input.complete(messages, input.specs);
  }

  if (reply.tool_calls?.length) {
    messages.push({ role: 'user', content: 'Reply with the JSON narrative now.' });
    reply = await input.complete(messages, null);
  }

  const guarded = guardNarrative(
    keepLayout(proseOnly(scrubIds(narrativeFrom(reply.content))), laidOut),
    allowed.join('\n'),
    blocks.length > 0,
  );
  return { ...guarded, blocks: blocks.slice(0, 6), toolNames };
}
