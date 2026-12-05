import { sql } from 'drizzle-orm';
import {
  date,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companyId, pk, syncCols } from './_common';
import { chemists, doctors, stockists } from './masters';
import { divisions, products } from './products';
import { companies, territories, users } from './tenancy';

/** Who belongs to a field force. An open row has ended_on null. A field person has exactly one. */
export const userDivisionMembers = pgTable(
  'user_division_members',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    divisionId: uuid('division_id')
      .notNull()
      .references(() => divisions.id),
    startedOn: date('started_on')
      .notNull()
      .default(sql`current_date`),
    endedOn: date('ended_on'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('user_division_members_open_uq')
      .on(t.userId, t.divisionId)
      .where(sql`${t.endedOn} is null and ${t.deletedAt} is null`),
    index('user_division_members_user_idx').on(t.companyId, t.userId),
  ],
);

export const doctorDivisionCoverage = pgTable(
  'doctor_division_coverage',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    doctorId: uuid('doctor_id')
      .notNull()
      .references(() => doctors.id),
    divisionId: uuid('division_id')
      .notNull()
      .references(() => divisions.id),
    territoryId: uuid('territory_id')
      .notNull()
      .references(() => territories.id),
    startedOn: date('started_on')
      .notNull()
      .default(sql`current_date`),
    endedOn: date('ended_on'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('doctor_division_coverage_open_uq')
      .on(t.doctorId, t.divisionId)
      .where(sql`${t.endedOn} is null and ${t.deletedAt} is null`),
  ],
);

export const chemistDivisionCoverage = pgTable(
  'chemist_division_coverage',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    chemistId: uuid('chemist_id')
      .notNull()
      .references(() => chemists.id),
    divisionId: uuid('division_id')
      .notNull()
      .references(() => divisions.id),
    territoryId: uuid('territory_id')
      .notNull()
      .references(() => territories.id),
    startedOn: date('started_on')
      .notNull()
      .default(sql`current_date`),
    endedOn: date('ended_on'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('chemist_division_coverage_open_uq')
      .on(t.chemistId, t.divisionId)
      .where(sql`${t.endedOn} is null and ${t.deletedAt} is null`),
  ],
);

export const stockistDivisions = pgTable(
  'stockist_divisions',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    stockistId: uuid('stockist_id')
      .notNull()
      .references(() => stockists.id),
    divisionId: uuid('division_id')
      .notNull()
      .references(() => divisions.id),
    startedOn: date('started_on')
      .notNull()
      .default(sql`current_date`),
    endedOn: date('ended_on'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('stockist_divisions_open_uq')
      .on(t.stockistId, t.divisionId)
      .where(sql`${t.endedOn} is null and ${t.deletedAt} is null`),
  ],
);

/** Append-only record of create, rename, transfer, move, assign, close. */
export const divisionEvents = pgTable(
  'division_events',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    kind: text('kind').notNull(),
    actorId: uuid('actor_id')
      .notNull()
      .references(() => users.id),
    subjectUserId: uuid('subject_user_id').references(() => users.id),
    productId: uuid('product_id').references(() => products.id),
    doctorId: uuid('doctor_id').references(() => doctors.id),
    chemistId: uuid('chemist_id').references(() => chemists.id),
    stockistId: uuid('stockist_id').references(() => stockists.id),
    fromDivisionId: uuid('from_division_id').references(() => divisions.id),
    toDivisionId: uuid('to_division_id').references(() => divisions.id),
    detail: jsonb('detail'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('division_events_company_idx').on(t.companyId, t.createdAt)],
);
