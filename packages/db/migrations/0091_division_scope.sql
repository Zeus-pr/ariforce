-- GENERATED from packages/db/drizzle/0091_division_scope.sql by scripts/sql-files.ts. Do not edit.
-- Apply in filename order. Safe to re-run: skipped if already recorded in public.ariforce_migrations.
BEGIN;
SET LOCAL search_path = public, extensions;
CREATE TABLE IF NOT EXISTS public.ariforce_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.ariforce_migrations ENABLE ROW LEVEL SECURITY;
DO $ariforce_migration$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ariforce_migrations WHERE name = '0091_division_scope') THEN
    RAISE NOTICE 'skip 0091_division_scope (already applied)';
    RETURN;
  END IF;
  EXECUTE $ariforce_stmt$-- Once a company has division memberships, lists and visits follow those memberships.
-- A distribution head stays company-wide: stockists, products, and sales, not one field force.
CREATE OR REPLACE FUNCTION division_company_sales(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM user_roles ur
    JOIN roles r ON r.id = ur.role_id AND r.deleted_at IS NULL
    WHERE ur.user_id = p_user AND r.key = 'distribution_head'
  )
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_books_on(p_company uuid) RETURNS boolean
LANGUAGE sql STABLE AS $fn$
  SELECT EXISTS (
    SELECT 1 FROM user_division_members
    WHERE company_id = p_company AND ended_on IS NULL AND deleted_at IS NULL
  )
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_scope(p_user uuid) RETURNS uuid[]
LANGUAGE sql STABLE AS $fn$
  SELECT COALESCE(array_agg(division_id), ARRAY[]::uuid[])
  FROM user_division_members
  WHERE user_id = p_user AND ended_on IS NULL AND deleted_at IS NULL
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_product_ok(p_user uuid, p_product uuid) RETURNS boolean
LANGUAGE sql STABLE AS $fn$
  SELECT CASE
    WHEN division_company_sales(p_user) THEN true
    WHEN NOT division_books_on((SELECT company_id FROM users WHERE id = p_user)) THEN true
    ELSE EXISTS (
      SELECT 1 FROM products p
      WHERE p.id = p_product AND p.deleted_at IS NULL
        AND p.division_id = ANY(division_scope(p_user))
    )
  END
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_outlet_ok(p_user uuid, p_kind text, p_outlet uuid) RETURNS boolean
LANGUAGE sql STABLE AS $fn$
  SELECT CASE
    WHEN NOT division_books_on((SELECT company_id FROM users WHERE id = p_user)) THEN true
    WHEN p_kind = 'stockist' AND division_company_sales(p_user) THEN true
    WHEN cardinality(division_scope(p_user)) = 0 THEN false
    WHEN p_kind = 'doctor' THEN
      EXISTS (
        SELECT 1 FROM doctor_division_coverage c
        WHERE c.doctor_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
          AND c.division_id = ANY(division_scope(p_user))
      )
      OR (
        cardinality(division_scope(p_user)) > 1
        AND NOT EXISTS (
          SELECT 1 FROM doctor_division_coverage c
          WHERE c.doctor_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
        )
      )
    WHEN p_kind = 'chemist' THEN
      EXISTS (
        SELECT 1 FROM chemist_division_coverage c
        WHERE c.chemist_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
          AND c.division_id = ANY(division_scope(p_user))
      )
      OR (
        cardinality(division_scope(p_user)) > 1
        AND NOT EXISTS (
          SELECT 1 FROM chemist_division_coverage c
          WHERE c.chemist_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
        )
      )
    WHEN p_kind = 'stockist' THEN
      EXISTS (
        SELECT 1 FROM stockist_divisions c
        WHERE c.stockist_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
          AND c.division_id = ANY(division_scope(p_user))
      )
      OR (
        cardinality(division_scope(p_user)) > 1
        AND NOT EXISTS (
          SELECT 1 FROM stockist_divisions c
          WHERE c.stockist_id = p_outlet AND c.ended_on IS NULL AND c.deleted_at IS NULL
        )
      )
    ELSE false
  END
$fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_attach_new(p_user uuid, p_kind text, p_id uuid) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; scope uuid[]; div uuid; terr uuid;
BEGIN
  SELECT company_id INTO c FROM users WHERE id = p_user;
  IF c IS NULL OR NOT division_books_on(c) THEN RETURN; END IF;
  scope := division_scope(p_user);
  IF cardinality(scope) <> 1 THEN RETURN; END IF;
  div := scope[1];
  IF p_kind = 'doctor' THEN
    SELECT territory_id INTO terr FROM doctors WHERE id = p_id;
    INSERT INTO doctor_division_coverage (company_id, doctor_id, division_id, territory_id)
    SELECT c, p_id, div, terr
    WHERE terr IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM doctor_division_coverage x
      WHERE x.doctor_id = p_id AND x.division_id = div AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  ELSIF p_kind = 'chemist' THEN
    SELECT territory_id INTO terr FROM chemists WHERE id = p_id;
    INSERT INTO chemist_division_coverage (company_id, chemist_id, division_id, territory_id)
    SELECT c, p_id, div, terr
    WHERE terr IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM chemist_division_coverage x
      WHERE x.chemist_id = p_id AND x.division_id = div AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  ELSIF p_kind = 'stockist' THEN
    INSERT INTO stockist_divisions (company_id, stockist_id, division_id)
    SELECT c, p_id, div
    WHERE NOT EXISTS (
      SELECT 1 FROM stockist_divisions x
      WHERE x.stockist_id = p_id AND x.division_id = div AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  END IF;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_place_person(p_actor uuid, p_user uuid, p_to uuid, p_manager uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; rk integer; mr integer; openw text; v_id uuid;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM division_require(c, p_to);
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_user AND u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active') THEN
    PERFORM division_fail('USER_NOT_FOUND');
  END IF;
  rk := division_rank(p_user);
  IF rk < 1 OR rk > 7 THEN PERFORM division_fail('NOT_FIELD'); END IF;
  IF EXISTS (
    SELECT 1 FROM user_division_members m
    WHERE m.user_id = p_user AND m.ended_on IS NULL AND m.deleted_at IS NULL
  ) THEN PERFORM division_fail('ALREADY_PLACED'); END IF;
  openw := division_open_work(p_user);
  IF openw IS NOT NULL THEN PERFORM division_fail('OPEN_WORK', openw); END IF;
  IF p_manager = p_user THEN PERFORM division_fail('MANAGER_IS_SELF'); END IF;
  IF NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p_manager AND u.company_id = c AND u.deleted_at IS NULL AND u.status = 'active') THEN
    PERFORM division_fail('MANAGER_NOT_FOUND');
  END IF;
  mr := division_rank(p_manager);
  IF mr = 8 OR (mr BETWEEN 1 AND 7) THEN
    IF NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = p_manager AND m.division_id = p_to AND m.ended_on IS NULL AND m.deleted_at IS NULL
    ) THEN PERFORM division_fail('MANAGER_OTHER_DIVISION'); END IF;
  ELSE
    PERFORM division_fail('MANAGER_NOT_IN_LINE');
  END IF;
  INSERT INTO user_division_members (company_id, user_id, division_id) VALUES (c, p_user, p_to);
  UPDATE users SET manager_id = p_manager, updated_at = now() WHERE id = p_user;
  v_id := division_event(c, 'person_place', p_actor, p_user, NULL, NULL, NULL, NULL, NULL, p_to);
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  INSERT INTO public.ariforce_migrations (name) VALUES ('0091_division_scope');
END
$ariforce_migration$;
COMMIT;
