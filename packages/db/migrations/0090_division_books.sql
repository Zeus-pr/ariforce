-- GENERATED from packages/db/drizzle/0090_division_books.sql by scripts/sql-files.ts. Do not edit.
-- Apply in filename order. Safe to re-run: skipped if already recorded in public.ariforce_migrations.
BEGIN;
SET LOCAL search_path = public, extensions;
CREATE TABLE IF NOT EXISTS public.ariforce_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.ariforce_migrations ENABLE ROW LEVEL SECURITY;
DO $ariforce_migration$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ariforce_migrations WHERE name = '0090_division_books') THEN
    RAISE NOTICE 'skip 0090_division_books (already applied)';
    RETURN;
  END IF;
  EXECUTE $ariforce_stmt$-- Field-force divisions. Therapy classes move to product_categories.
-- Transfers are functions so a screen cannot skip a guard.
ALTER TABLE divisions ADD COLUMN IF NOT EXISTS signup_open boolean DEFAULT false NOT NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE divisions ADD COLUMN IF NOT EXISTS closed_at timestamptz;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS product_categories (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  code text NOT NULL,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS product_categories_company_code_uq ON product_categories (company_id, code);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE products ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES product_categories(id);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS user_division_members (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  user_id uuid NOT NULL REFERENCES users(id),
  division_id uuid NOT NULL REFERENCES divisions(id),
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS user_division_members_open_uq ON user_division_members (user_id, division_id) WHERE ended_on IS NULL AND deleted_at IS NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE INDEX IF NOT EXISTS user_division_members_user_idx ON user_division_members (company_id, user_id);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS doctor_division_coverage (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  doctor_id uuid NOT NULL REFERENCES doctors(id),
  division_id uuid NOT NULL REFERENCES divisions(id),
  territory_id uuid NOT NULL REFERENCES territories(id),
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS doctor_division_coverage_open_uq ON doctor_division_coverage (doctor_id, division_id) WHERE ended_on IS NULL AND deleted_at IS NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS chemist_division_coverage (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  chemist_id uuid NOT NULL REFERENCES chemists(id),
  division_id uuid NOT NULL REFERENCES divisions(id),
  territory_id uuid NOT NULL REFERENCES territories(id),
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS chemist_division_coverage_open_uq ON chemist_division_coverage (chemist_id, division_id) WHERE ended_on IS NULL AND deleted_at IS NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS stockist_divisions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  stockist_id uuid NOT NULL REFERENCES stockists(id),
  division_id uuid NOT NULL REFERENCES divisions(id),
  started_on date NOT NULL DEFAULT current_date,
  ended_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  version integer NOT NULL DEFAULT 1
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS stockist_divisions_open_uq ON stockist_divisions (stockist_id, division_id) WHERE ended_on IS NULL AND deleted_at IS NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE TABLE IF NOT EXISTS division_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES companies(id),
  kind text NOT NULL,
  actor_id uuid NOT NULL REFERENCES users(id),
  subject_user_id uuid REFERENCES users(id),
  product_id uuid REFERENCES products(id),
  doctor_id uuid REFERENCES doctors(id),
  chemist_id uuid REFERENCES chemists(id),
  stockist_id uuid REFERENCES stockists(id),
  from_division_id uuid REFERENCES divisions(id),
  to_division_id uuid REFERENCES divisions(id),
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE INDEX IF NOT EXISTS division_events_company_idx ON division_events (company_id, created_at);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE stock_statements ADD COLUMN IF NOT EXISTS division_id uuid REFERENCES divisions(id);$ariforce_stmt$;
  EXECUTE $ariforce_stmt$DROP INDEX IF EXISTS stock_statements_stockist_month_uq;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE UNIQUE INDEX IF NOT EXISTS stock_statements_stockist_division_month_uq
  ON stock_statements (company_id, stockist_id, (coalesce(division_id, '00000000-0000-0000-0000-000000000000'::uuid)), month)
  WHERE deleted_at IS NULL;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$DO $pol$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['product_categories','user_division_members','doctor_division_coverage','chemist_division_coverage','stockist_divisions','division_events'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I TO ariforce_app USING (company_id = app_company_id()) WITH CHECK (company_id = app_company_id())', t);
  END LOOP;
END $pol$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$GRANT SELECT, INSERT, UPDATE ON product_categories, user_division_members, doctor_division_coverage, chemist_division_coverage, stockist_divisions TO ariforce_app;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$GRANT SELECT, INSERT ON division_events TO ariforce_app;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$REVOKE UPDATE, DELETE, TRUNCATE ON division_events FROM ariforce_app, PUBLIC;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_fail(code text, detail text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql AS $fn$
BEGIN
  IF detail IS NULL THEN
    RAISE EXCEPTION '%', code USING ERRCODE = 'P0001';
  ELSE
    RAISE EXCEPTION '%', code USING ERRCODE = 'P0001', DETAIL = detail;
  END IF;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_rank(p_user uuid) RETURNS integer
LANGUAGE sql STABLE AS $fn$
  SELECT COALESCE(MAX(r.rank), 0)
  FROM user_roles ur
  JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
  WHERE ur.user_id = p_user
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_assert_admin(p_actor uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid;
BEGIN
  SELECT u.company_id INTO c FROM users u
  WHERE u.id = p_actor AND u.deleted_at IS NULL AND u.status = 'active';
  IF c IS NULL THEN PERFORM division_fail('ACTOR_NOT_FOUND'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_actor AND r.key = 'system_admin' AND r.deleted_at IS NULL AND r.company_id = c
  ) THEN PERFORM division_fail('NOT_ADMIN'); END IF;
  RETURN c;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_open_work(p_user uuid) RETURNS text
LANGUAGE sql STABLE AS $fn$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM dcrs d WHERE d.user_id = p_user AND d.deleted_at IS NULL AND d.status IN ('draft','submitted')) THEN 'dcr'
    WHEN EXISTS (SELECT 1 FROM expense_claims e WHERE e.user_id = p_user AND e.deleted_at IS NULL AND e.status IN ('draft','submitted')) THEN 'expense'
    WHEN EXISTS (SELECT 1 FROM leave_requests l WHERE l.user_id = p_user AND l.deleted_at IS NULL AND l.status = 'pending') THEN 'leave'
    WHEN EXISTS (SELECT 1 FROM tour_plans t WHERE t.user_id = p_user AND t.deleted_at IS NULL AND t.status IN ('draft','submitted')) THEN 'tour_plan'
    WHEN EXISTS (SELECT 1 FROM tour_plan_submissions s WHERE s.user_id = p_user AND s.deleted_at IS NULL AND s.status = 'submitted') THEN 'tour_plan'
    WHEN EXISTS (SELECT 1 FROM stock_statements ss WHERE ss.submitted_by = p_user AND ss.deleted_at IS NULL AND ss.status IN ('draft','pending')) THEN 'stock_statement'
    ELSE NULL
  END
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_event(
  p_company uuid, p_kind text, p_actor uuid,
  p_user uuid, p_product uuid, p_doctor uuid, p_chemist uuid, p_stockist uuid,
  p_from uuid, p_to uuid
) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE v_id uuid := extensions.gen_random_uuid();
BEGIN
  INSERT INTO division_events (
    id, company_id, kind, actor_id, subject_user_id, product_id, doctor_id, chemist_id, stockist_id,
    from_division_id, to_division_id
  ) VALUES (
    v_id, p_company, p_kind, p_actor, p_user, p_product, p_doctor, p_chemist, p_stockist, p_from, p_to
  );
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION user_division_members_check() RETURNS trigger
LANGUAGE plpgsql AS $fn$
DECLARE rk integer; n integer; uid uuid;
BEGIN
  uid := NEW.user_id;
  rk := division_rank(uid);
  SELECT count(*) INTO n FROM user_division_members
  WHERE user_id = uid AND ended_on IS NULL AND deleted_at IS NULL;
  IF rk BETWEEN 1 AND 7 AND n <> 1 THEN
    PERFORM division_fail('FIELD_MEMBERSHIP', n::text);
  END IF;
  RETURN NULL;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$DROP TRIGGER IF EXISTS user_division_members_field ON user_division_members;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE CONSTRAINT TRIGGER user_division_members_field
AFTER INSERT OR UPDATE ON user_division_members
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION user_division_members_check();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_require(p_company uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE ok boolean;
BEGIN
  SELECT true INTO ok FROM divisions d
  WHERE d.id = p_division AND d.company_id = p_company AND d.deleted_at IS NULL AND d.active AND d.closed_at IS NULL;
  IF ok IS NULL THEN PERFORM division_fail('DIVISION_CLOSED'); END IF;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_create(p_actor uuid, p_code text, p_name text) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := extensions.gen_random_uuid(); adm uuid;
BEGIN
  c := division_assert_admin(p_actor);
  BEGIN
    INSERT INTO divisions (id, company_id, code, name, active, signup_open)
    VALUES (v_id, c, p_code, p_name, true, false);
  EXCEPTION WHEN unique_violation THEN
    PERFORM division_fail('DIVISION_CODE_TAKEN');
  END;
  FOR adm IN
    SELECT ur.user_id FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL AND r.key = 'system_admin' AND r.company_id = c
    JOIN users u ON u.id = ur.user_id AND u.deleted_at IS NULL AND u.status = 'active'
  LOOP
    INSERT INTO user_division_members (company_id, user_id, division_id)
    SELECT c, adm, v_id
    WHERE NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = adm AND m.division_id = v_id AND m.ended_on IS NULL AND m.deleted_at IS NULL
    );
  END LOOP;
  PERFORM division_event(c, 'create', p_actor, NULL, NULL, NULL, NULL, NULL, NULL, v_id);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_rename(p_actor uuid, p_division uuid, p_name text) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; n integer;
BEGIN
  c := division_assert_admin(p_actor);
  UPDATE divisions SET name = p_name, updated_at = now()
  WHERE id = p_division AND company_id = c AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM division_fail('DIVISION_NOT_FOUND'); END IF;
  PERFORM division_event(c, 'rename', p_actor, NULL, NULL, NULL, NULL, NULL, NULL, p_division);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_grant_member(p_actor uuid, p_user uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; rk integer;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM division_require(c, p_division);
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active') THEN
    PERFORM division_fail('USER_NOT_FOUND');
  END IF;
  rk := division_rank(p_user);
  IF rk BETWEEN 1 AND 7 THEN PERFORM division_fail('FIELD_HAS_ONE'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_user AND r.deleted_at IS NULL AND r.key IN ('system_admin','director')
  ) THEN PERFORM division_fail('NOT_OVERSIGHT'); END IF;
  INSERT INTO user_division_members (company_id, user_id, division_id)
  SELECT c, p_user, p_division
  WHERE NOT EXISTS (
    SELECT 1 FROM user_division_members m
    WHERE m.user_id = p_user AND m.division_id = p_division AND m.ended_on IS NULL AND m.deleted_at IS NULL
  );
  PERFORM division_event(c, 'grant_member', p_actor, p_user, NULL, NULL, NULL, NULL, NULL, p_division);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_transfer_person(p_actor uuid, p_user uuid, p_to uuid, p_manager uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_from uuid; rk integer; mr integer; openw text; v_id uuid;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM division_require(c, p_to);
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active') THEN
    PERFORM division_fail('USER_NOT_FOUND');
  END IF;
  rk := division_rank(p_user);
  IF rk < 1 OR rk > 7 THEN PERFORM division_fail('NOT_FIELD'); END IF;
  SELECT m.division_id INTO v_from FROM user_division_members m
  WHERE m.user_id = p_user AND m.ended_on IS NULL AND m.deleted_at IS NULL;
  IF v_from IS NULL THEN PERFORM division_fail('NO_MEMBERSHIP'); END IF;
  IF v_from = p_to THEN PERFORM division_fail('SAME_DIVISION'); END IF;
  openw := division_open_work(p_user);
  IF openw IS NOT NULL THEN PERFORM division_fail('OPEN_WORK', openw); END IF;
  IF p_manager = p_user THEN PERFORM division_fail('MANAGER_IS_SELF'); END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_manager AND u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active') THEN
    PERFORM division_fail('MANAGER_NOT_FOUND');
  END IF;
  mr := division_rank(p_manager);
  IF mr = 8 THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = p_manager AND m.division_id = p_to AND m.ended_on IS NULL AND m.deleted_at IS NULL
    ) THEN PERFORM division_fail('MANAGER_OTHER_DIVISION'); END IF;
  ELSIF mr BETWEEN 1 AND 7 THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = p_manager AND m.division_id = p_to AND m.ended_on IS NULL AND m.deleted_at IS NULL
    ) THEN PERFORM division_fail('MANAGER_OTHER_DIVISION'); END IF;
  ELSE
    PERFORM division_fail('MANAGER_NOT_IN_LINE');
  END IF;
  UPDATE user_division_members SET ended_on = current_date, updated_at = now()
  WHERE user_id = p_user AND division_id = v_from AND ended_on IS NULL AND deleted_at IS NULL;
  INSERT INTO user_division_members (company_id, user_id, division_id) VALUES (c, p_user, p_to);
  UPDATE users SET manager_id = p_manager, updated_at = now() WHERE id = p_user;
  v_id := division_event(c, 'person_transfer', p_actor, p_user, NULL, NULL, NULL, NULL, v_from, p_to);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_move_product(p_actor uuid, p_product uuid, p_to uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_from uuid; v_id uuid;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM division_require(c, p_to);
  SELECT p.division_id INTO v_from FROM products p
  WHERE p.id = p_product AND p.company_id = c AND p.deleted_at IS NULL;
  IF v_from IS NULL THEN PERFORM division_fail('PRODUCT_NOT_FOUND'); END IF;
  IF v_from = p_to THEN PERFORM division_fail('SAME_DIVISION'); END IF;
  UPDATE products SET division_id = p_to, updated_at = now() WHERE id = p_product;
  v_id := division_event(c, 'product_move', p_actor, NULL, p_product, NULL, NULL, NULL, v_from, p_to);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_can_cover(p_actor uuid, p_company uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
BEGIN
  IF EXISTS (
    SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
    WHERE ur.user_id = p_actor AND r.key = 'system_admin' AND r.deleted_at IS NULL AND r.company_id = p_company
  ) THEN RETURN; END IF;
  IF division_rank(p_actor) < 3 THEN PERFORM division_fail('NOT_ALLOWED'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM user_division_members m
    WHERE m.user_id = p_actor AND m.division_id = p_division AND m.ended_on IS NULL AND m.deleted_at IS NULL
  ) THEN PERFORM division_fail('NOT_IN_DIVISION'); END IF;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_cover_doctor(p_actor uuid, p_doctor uuid, p_division uuid, p_territory uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := extensions.gen_random_uuid();
BEGIN
  c := (SELECT company_id FROM users WHERE id = p_actor AND deleted_at IS NULL AND status = 'active');
  IF c IS NULL THEN PERFORM division_fail('ACTOR_NOT_FOUND'); END IF;
  PERFORM division_require(c, p_division);
  PERFORM division_can_cover(p_actor, c, p_division);
  IF NOT EXISTS (SELECT 1 FROM doctors d WHERE d.id = p_doctor AND d.company_id = c AND d.deleted_at IS NULL) THEN
    PERFORM division_fail('DOCTOR_NOT_FOUND');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM territories t WHERE t.id = p_territory AND t.company_id = c AND t.deleted_at IS NULL) THEN
    PERFORM division_fail('TERRITORY_NOT_FOUND');
  END IF;
  IF EXISTS (
    SELECT 1 FROM doctor_division_coverage x
    WHERE x.doctor_id = p_doctor AND x.division_id = p_division AND x.ended_on IS NULL AND x.deleted_at IS NULL
  ) THEN PERFORM division_fail('ALREADY_COVERED'); END IF;
  INSERT INTO doctor_division_coverage (id, company_id, doctor_id, division_id, territory_id)
  VALUES (v_id, c, p_doctor, p_division, p_territory);
  PERFORM division_event(c, 'doctor_cover', p_actor, NULL, NULL, p_doctor, NULL, NULL, NULL, p_division);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_uncover_doctor(p_actor uuid, p_doctor uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; n integer;
BEGIN
  c := (SELECT company_id FROM users WHERE id = p_actor AND deleted_at IS NULL AND status = 'active');
  IF c IS NULL THEN PERFORM division_fail('ACTOR_NOT_FOUND'); END IF;
  PERFORM division_can_cover(p_actor, c, p_division);
  UPDATE doctor_division_coverage SET ended_on = current_date, updated_at = now()
  WHERE doctor_id = p_doctor AND division_id = p_division AND company_id = c AND ended_on IS NULL AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM division_fail('NOT_COVERED'); END IF;
  PERFORM division_event(c, 'doctor_uncover', p_actor, NULL, NULL, p_doctor, NULL, NULL, p_division, NULL);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_cover_chemist(p_actor uuid, p_chemist uuid, p_division uuid, p_territory uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := extensions.gen_random_uuid();
BEGIN
  c := (SELECT company_id FROM users WHERE id = p_actor AND deleted_at IS NULL AND status = 'active');
  IF c IS NULL THEN PERFORM division_fail('ACTOR_NOT_FOUND'); END IF;
  PERFORM division_require(c, p_division);
  PERFORM division_can_cover(p_actor, c, p_division);
  IF NOT EXISTS (SELECT 1 FROM chemists d WHERE d.id = p_chemist AND d.company_id = c AND d.deleted_at IS NULL) THEN
    PERFORM division_fail('CHEMIST_NOT_FOUND');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM territories t WHERE t.id = p_territory AND t.company_id = c AND t.deleted_at IS NULL) THEN
    PERFORM division_fail('TERRITORY_NOT_FOUND');
  END IF;
  IF EXISTS (
    SELECT 1 FROM chemist_division_coverage x
    WHERE x.chemist_id = p_chemist AND x.division_id = p_division AND x.ended_on IS NULL AND x.deleted_at IS NULL
  ) THEN PERFORM division_fail('ALREADY_COVERED'); END IF;
  INSERT INTO chemist_division_coverage (id, company_id, chemist_id, division_id, territory_id)
  VALUES (v_id, c, p_chemist, p_division, p_territory);
  PERFORM division_event(c, 'chemist_cover', p_actor, NULL, NULL, NULL, p_chemist, NULL, NULL, p_division);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_uncover_chemist(p_actor uuid, p_chemist uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; n integer;
BEGIN
  c := (SELECT company_id FROM users WHERE id = p_actor AND deleted_at IS NULL AND status = 'active');
  IF c IS NULL THEN PERFORM division_fail('ACTOR_NOT_FOUND'); END IF;
  PERFORM division_can_cover(p_actor, c, p_division);
  UPDATE chemist_division_coverage SET ended_on = current_date, updated_at = now()
  WHERE chemist_id = p_chemist AND division_id = p_division AND company_id = c AND ended_on IS NULL AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM division_fail('NOT_COVERED'); END IF;
  PERFORM division_event(c, 'chemist_uncover', p_actor, NULL, NULL, NULL, p_chemist, NULL, p_division, NULL);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_link_stockist(p_actor uuid, p_stockist uuid, p_division uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := extensions.gen_random_uuid();
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM division_require(c, p_division);
  IF NOT EXISTS (SELECT 1 FROM stockists s WHERE s.id = p_stockist AND s.company_id = c AND s.deleted_at IS NULL) THEN
    PERFORM division_fail('STOCKIST_NOT_FOUND');
  END IF;
  IF EXISTS (
    SELECT 1 FROM stockist_divisions x
    WHERE x.stockist_id = p_stockist AND x.division_id = p_division AND x.ended_on IS NULL AND x.deleted_at IS NULL
  ) THEN PERFORM division_fail('ALREADY_LINKED'); END IF;
  INSERT INTO stockist_divisions (id, company_id, stockist_id, division_id) VALUES (v_id, c, p_stockist, p_division);
  PERFORM division_event(c, 'stockist_link', p_actor, NULL, NULL, NULL, NULL, p_stockist, NULL, p_division);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_unlink_stockist(p_actor uuid, p_stockist uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; n integer;
BEGIN
  c := division_assert_admin(p_actor);
  IF EXISTS (
    SELECT 1 FROM stock_statements ss
    WHERE ss.stockist_id = p_stockist AND ss.company_id = c AND ss.deleted_at IS NULL
      AND ss.status IN ('draft','pending')
      AND (ss.division_id = p_division OR ss.division_id IS NULL)
  ) THEN PERFORM division_fail('STATEMENT_OPEN'); END IF;
  UPDATE stockist_divisions SET ended_on = current_date, updated_at = now()
  WHERE stockist_id = p_stockist AND division_id = p_division AND company_id = c AND ended_on IS NULL AND deleted_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM division_fail('NOT_LINKED'); END IF;
  PERFORM division_event(c, 'stockist_unlink', p_actor, NULL, NULL, NULL, NULL, p_stockist, p_division, NULL);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_close(p_actor uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; n integer;
BEGIN
  c := division_assert_admin(p_actor);
  IF NOT EXISTS (SELECT 1 FROM divisions d WHERE d.id = p_division AND d.company_id = c AND d.deleted_at IS NULL) THEN
    PERFORM division_fail('DIVISION_NOT_FOUND');
  END IF;
  IF EXISTS (SELECT 1 FROM divisions d WHERE d.id = p_division AND (d.active = false OR d.closed_at IS NOT NULL)) THEN
    PERFORM division_fail('DIVISION_CLOSED');
  END IF;
  IF EXISTS (
    SELECT 1 FROM user_division_members m
    JOIN users u ON u.id = m.user_id AND u.deleted_at IS NULL AND u.status = 'active'
    WHERE m.division_id = p_division AND m.ended_on IS NULL AND m.deleted_at IS NULL
      AND division_rank(m.user_id) BETWEEN 1 AND 7
  ) THEN PERFORM division_fail('CLOSE_HAS_PEOPLE'); END IF;
  IF EXISTS (
    SELECT 1 FROM products p WHERE p.division_id = p_division AND p.deleted_at IS NULL AND p.active
  ) THEN PERFORM division_fail('CLOSE_HAS_PRODUCTS'); END IF;
  IF EXISTS (
    SELECT 1 FROM stock_statements ss
    WHERE ss.division_id = p_division AND ss.deleted_at IS NULL AND ss.status IN ('draft','pending')
  ) THEN PERFORM division_fail('CLOSE_HAS_STATEMENTS'); END IF;
  UPDATE divisions SET active = false, closed_at = now(), updated_at = now() WHERE id = p_division;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN PERFORM division_fail('DIVISION_NOT_FOUND'); END IF;
  PERFORM division_event(c, 'close', p_actor, NULL, NULL, NULL, NULL, NULL, p_division, NULL);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_reopen(p_actor uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid;
BEGIN
  c := division_assert_admin(p_actor);
  UPDATE divisions SET active = true, closed_at = NULL, updated_at = now()
  WHERE id = p_division AND company_id = c AND deleted_at IS NULL AND (active = false OR closed_at IS NOT NULL);
  IF NOT FOUND THEN PERFORM division_fail('DIVISION_NOT_FOUND'); END IF;
  PERFORM division_event(c, 'reopen', p_actor, NULL, NULL, NULL, NULL, NULL, NULL, p_division);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_delete_unused(p_actor uuid, p_division uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid;
BEGIN
  c := division_assert_admin(p_actor);
  IF NOT EXISTS (SELECT 1 FROM divisions d WHERE d.id = p_division AND d.company_id = c AND d.deleted_at IS NULL) THEN
    PERFORM division_fail('DIVISION_NOT_FOUND');
  END IF;
  IF EXISTS (SELECT 1 FROM products p WHERE p.division_id = p_division) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (SELECT 1 FROM doctor_division_coverage x WHERE x.division_id = p_division) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (SELECT 1 FROM chemist_division_coverage x WHERE x.division_id = p_division) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (SELECT 1 FROM stockist_divisions x WHERE x.division_id = p_division) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (SELECT 1 FROM stock_statements ss WHERE ss.division_id = p_division) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (
    SELECT 1 FROM user_division_members m
    WHERE m.division_id = p_division AND m.deleted_at IS NULL AND division_rank(m.user_id) BETWEEN 1 AND 7
  ) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  IF EXISTS (
    SELECT 1 FROM division_events e
    WHERE (e.from_division_id = p_division OR e.to_division_id = p_division)
      AND e.kind IN ('person_transfer','product_move','doctor_cover','doctor_uncover','chemist_cover','chemist_uncover','stockist_link','stockist_unlink')
  ) THEN PERFORM division_fail('DIVISION_USED'); END IF;
  UPDATE user_division_members SET ended_on = current_date, updated_at = now()
  WHERE division_id = p_division AND ended_on IS NULL;
  UPDATE divisions SET deleted_at = now(), active = false, updated_at = now() WHERE id = p_division;
  PERFORM division_event(c, 'delete', p_actor, NULL, NULL, NULL, NULL, NULL, p_division, NULL);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_adopt(p_actor uuid, p_code text, p_name text) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; keeper uuid; old record; cat uuid;
BEGIN
  c := division_assert_admin(p_actor);
  SELECT id INTO keeper FROM divisions WHERE company_id = c AND code = p_code AND deleted_at IS NULL;
  IF keeper IS NULL THEN
    keeper := division_create(p_actor, p_code, p_name);
  END IF;
  FOR old IN
    SELECT id, code, name FROM divisions
    WHERE company_id = c AND deleted_at IS NULL AND id <> keeper
  LOOP
    SELECT id INTO cat FROM product_categories WHERE company_id = c AND code = old.code AND deleted_at IS NULL;
    IF cat IS NULL THEN
      INSERT INTO product_categories (company_id, code, name) VALUES (c, old.code, old.name) RETURNING id INTO cat;
    END IF;
    UPDATE products SET category_id = cat, division_id = keeper, updated_at = now()
    WHERE company_id = c AND division_id = old.id AND deleted_at IS NULL;
    UPDATE divisions SET deleted_at = now(), active = false, updated_at = now() WHERE id = old.id;
  END LOOP;
  INSERT INTO user_division_members (company_id, user_id, division_id)
  SELECT c, u.id, keeper FROM users u
  WHERE u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = u.id AND m.ended_on IS NULL AND m.deleted_at IS NULL
    );
  INSERT INTO doctor_division_coverage (company_id, doctor_id, division_id, territory_id)
  SELECT c, d.id, keeper, d.territory_id FROM doctors d
  WHERE d.company_id = c AND d.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM doctor_division_coverage x
      WHERE x.doctor_id = d.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  INSERT INTO chemist_division_coverage (company_id, chemist_id, division_id, territory_id)
  SELECT c, d.id, keeper, d.territory_id FROM chemists d
  WHERE d.company_id = c AND d.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM chemist_division_coverage x
      WHERE x.chemist_id = d.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  INSERT INTO stockist_divisions (company_id, stockist_id, division_id)
  SELECT c, s.id, keeper FROM stockists s
  WHERE s.company_id = c AND s.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM stockist_divisions x
      WHERE x.stockist_id = s.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  UPDATE divisions SET signup_open = true, active = true, closed_at = NULL, name = p_name, updated_at = now()
  WHERE id = keeper;
  PERFORM division_event(c, 'adopt', p_actor, NULL, NULL, NULL, NULL, NULL, NULL, keeper);
  RETURN keeper;
END $fn$;$ariforce_stmt$;
  INSERT INTO public.ariforce_migrations (name) VALUES ('0090_division_books');
END
$ariforce_migration$;
COMMIT;
