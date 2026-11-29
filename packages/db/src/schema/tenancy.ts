import { sql } from 'drizzle-orm';
import {
  date,
  boolean,
  geometry,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { companyId, multiPolygon, pk, syncCols } from './_common';

export const companies = pgTable('companies', {
  id: pk(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  timezone: text('timezone').notNull().default('Asia/Kolkata'),
  /** Field cycle length (#18). 'month' = calendar month; otherwise fixed N-day cycles from cycleAnchorDate. */
  cycleKind: text('cycle_kind', { enum: ['month', 'days'] })
    .notNull()
    .default('month'),
  cycleLengthDays: integer('cycle_length_days'),
  cycleAnchorDate: text('cycle_anchor_date'),
  /** Default doctor geofence radius in metres (#24). */
  defaultGeofenceM: integer('default_geofence_m').notNull().default(100),
  /** DCR lock: hours after day end before the DCR locks (#23). */
  dcrLockAfterHours: integer('dcr_lock_after_hours').notNull().default(24),
  /** Check-in policy (#24): reject fixes worse than this accuracy (metres). */
  geofenceMaxAccuracyM: integer('geofence_max_accuracy_m').notNull().default(200),
  /** true = reject out-of-fence visits; false = allow and flag. */
  geofenceBlockOutOfFence: boolean('geofence_block_out_of_fence').notNull().default(false),
  geofenceBlockMock: boolean('geofence_block_mock').notNull().default(true),
  /** Hard gate for DCR Presentation: must be within this many metres of a locked outlet location. */
  presentationGeofenceM: integer('presentation_geofence_m').notNull().default(300),
  /** Stricter accuracy floor when locking an outlet location (metres). */
  geoLockMaxAccuracyM: integer('geo_lock_max_accuracy_m').notNull().default(80),
  /** SFC (Standard Fare Chart) TA rate per km, INR; amounts are computed on write. */
  sfcRatePerKm: numeric('sfc_rate_per_km', { precision: 8, scale: 2 }).notNull().default('2.95'),
  /** Server TA/DA auto-draft on DCR submit (0052). Default off; turned on per company. */
  autoExpenseOnDcrSubmit: boolean('auto_expense_on_dcr_submit').notNull().default(false),
  ...syncCols(),
});

/**
 * Sales hierarchy (rank 1..8) plus the technical system_admin (rank 0, outside the hierarchy).
 * Renamed from the 0001 values in migration 0006_role_hierarchy (applied DBs keep their rows).
 */
export const roleKey = pgEnum('role_key', [
  'business_manager',
  'area_business_manager',
  'regional_business_manager',
  'zonal_business_manager',
  'sales_manager',
  'general_manager',
  'vice_president',
  'director',
  'system_admin',
  'hr',
  'distribution_head',
  'accountant',
]);

export const roles = pgTable(
  'roles',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    key: roleKey('key').notNull(),
    name: text('name').notNull(),
    rank: integer('rank').notNull(),
    permissions: text('permissions')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    ...syncCols(),
  },
  (t) => [uniqueIndex('roles_company_key_uq').on(t.companyId, t.key)],
);

/** pending/rejected: self sign-up awaiting or refused approval (no data access, cannot sign in). */
export const userStatus = pgEnum('user_status', [
  'invited',
  'active',
  'suspended',
  'pending',
  'rejected',
]);

/** Tenant user / employee profile. `authUserId` links to better-auth identity (#6). */
export const users = pgTable(
  'users',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    authUserId: text('auth_user_id').unique(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    phone: text('phone'),
    employeeCode: text('employee_code'),
    /** Free-text job title from HR (e.g. "Distribution Head"); independent of the RBAC role. */
    designation: text('designation'),
    /** Date of joining (from HR import); nullable. */
    joinedOn: date('joined_on'),
    /** Birthday. The direct manager is reminded each day from five days before through the day. */
    dateOfBirth: date('date_of_birth'),
    series: text('series'),
    gender: text('gender'),
    salutation: text('salutation'),
    firstName: text('first_name'),
    middleName: text('middle_name'),
    lastName: text('last_name'),
    hrUserId: text('hr_user_id'),
    createUser: boolean('create_user'),
    department: text('department'),
    branch: text('branch'),
    grade: text('grade'),
    employeeGroup: text('employee_group'),
    employmentType: text('employment_type'),
    /** HR status (Active, Inactive, Suspended, Left). Sign-in still uses `status`. */
    hrStatus: text('hr_status'),
    personalEmail: text('personal_email'),
    currentAddress: text('current_address'),
    permanentAddress: text('permanent_address'),
    city: text('city'),
    state: text('state'),
    pincode: text('pincode'),
    emergencyName: text('emergency_name'),
    emergencyPhone: text('emergency_phone'),
    attendanceDeviceId: text('attendance_device_id'),
    holidayList: text('holiday_list'),
    defaultShift: text('default_shift'),
    leaveApprover: text('leave_approver'),
    ctc: integer('ctc'),
    salaryMode: text('salary_mode'),
    bankName: text('bank_name'),
    bankAccount: text('bank_account'),
    ifsc: text('ifsc'),
    pan: text('pan'),
    pfAccount: text('pf_account'),
    esiNumber: text('esi_number'),
    maritalStatus: text('marital_status'),
    bloodGroup: text('blood_group'),
    passport: text('passport'),
    family: text('family'),
    confirmationDate: date('confirmation_date'),
    contractEnd: date('contract_end'),
    noticeDays: integer('notice_days'),
    retirementDate: date('retirement_date'),
    resignationDate: date('resignation_date'),
    relievingDate: date('relieving_date'),
    leaveEncashed: text('leave_encashed'),
    reasonForLeaving: text('reason_for_leaving'),
    feedback: text('feedback'),
    /** Reporting manager (people hierarchy; may differ from territory hierarchy). */
    managerId: uuid('manager_id'),
    status: userStatus('status').notNull().default('active'),
    /** Play review login. May pass Developer options after sign-in. A rep cannot set this. */
    reviewAccount: boolean('review_account').notNull().default(false),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('users_company_email_uq').on(t.companyId, sql`lower(${t.email})`),
    uniqueIndex('users_company_code_uq').on(t.companyId, t.employeeCode),
    index('users_manager_idx').on(t.companyId, t.managerId),
  ],
);

export const userRoles = pgTable(
  'user_roles',
  {
    companyId: companyId().references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id),
    createdAt: syncCols().createdAt,
  },
  (t) => [primaryKey({ columns: [t.userId, t.roleId] })],
);

export const territoryLevel = pgEnum('territory_level', [
  'national',
  'zone',
  'region',
  'area',
  'headquarter',
  'territory',
]);

/** Territory tree: National > Zone > Region > Area > HQ > Territory (0042). `path` = dot-joined ancestor ids incl. self. */
export const territories = pgTable(
  'territories',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    parentId: uuid('parent_id'),
    level: territoryLevel('level').notNull(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    path: text('path').notNull(),
    city: text('city'),
    /** ariforce_territory_key(name) for level 'territory'; unique per company + HQ (0042). */
    territoryKey: text('territory_key'),
    state: text('state'),
    centroid: geometry('centroid', { type: 'point', mode: 'xy', srid: 4326 }),
    boundary: multiPolygon('boundary'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('territories_company_code_uq').on(t.companyId, t.code),
    uniqueIndex('territories_hq_territory_key_uq')
      .on(t.companyId, t.parentId, t.territoryKey)
      .where(sql`${t.territoryKey} is not null and ${t.deletedAt} is null`),
    index('territories_path_idx').on(t.companyId, t.path.op('text_pattern_ops')),
    index('territories_boundary_gix').using('gist', t.boundary),
  ],
);

/** User <-> territory assignment. A manager's scope = subtree of their territories. */
export const userTerritories = pgTable(
  'user_territories',
  {
    companyId: companyId().references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    territoryId: uuid('territory_id')
      .notNull()
      .references(() => territories.id),
    isPrimary: boolean('is_primary').notNull().default(true),
    createdAt: syncCols().createdAt,
  },
  (t) => [primaryKey({ columns: [t.userId, t.territoryId] })],
);

/**
 * Single-use employee invites. Only the SHA-256 of the token is stored; the token itself travels in
 * the invite link. Accepting creates the auth identity and activates the user.
 */
export const userInvites = pgTable(
  'user_invites',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdBy: uuid('created_by'),
    ...syncCols(),
  },
  (t) => [
    uniqueIndex('user_invites_token_uq').on(t.tokenHash),
    index('user_invites_user_idx').on(t.companyId, t.userId),
  ],
);

/**
 * Self sign-up requests (public POST /v1/auth/sign-up-request). The requested role is only a request;
 * roles are granted on approval by a system admin or a manager above the requested role.
 */
export const signupRequests = pgTable(
  'signup_requests',
  {
    id: pk(),
    companyId: companyId().references(() => companies.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    requestedRole: roleKey('requested_role').notNull(),
    requestedTerritoryId: uuid('requested_territory_id').references(() => territories.id),
    requestedManagerId: uuid('requested_manager_id').references(() => users.id),
    status: text('status', { enum: ['pending', 'approved', 'rejected'] })
      .notNull()
      .default('pending'),
    approvedRole: roleKey('approved_role'),
    decidedBy: uuid('decided_by').references(() => users.id),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    reason: text('reason'),
    ...syncCols(),
  },
  (t) => [
    index('signup_requests_status_idx').on(t.companyId, t.status),
    uniqueIndex('signup_requests_pending_user_uq')
      .on(t.userId)
      .where(sql`status = 'pending'`),
  ],
);
