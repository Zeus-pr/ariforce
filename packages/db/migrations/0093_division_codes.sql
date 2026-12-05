-- GENERATED from packages/db/drizzle/0093_division_codes.sql by scripts/sql-files.ts. Do not edit.
-- Apply in filename order. Safe to re-run: skipped if already recorded in public.ariforce_migrations.
BEGIN;
SET LOCAL search_path = public, extensions;
CREATE TABLE IF NOT EXISTS public.ariforce_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.ariforce_migrations ENABLE ROW LEVEL SECURITY;
DO $ariforce_migration$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ariforce_migrations WHERE name = '0093_division_codes') THEN
    RAISE NOTICE 'skip 0093_division_codes (already applied)';
    RETURN;
  END IF;
  EXECUTE $ariforce_stmt$-- The app role cannot use the extensions schema, so a rename died as an internal error.
-- Division codes are a short code from the name, like a product code, and the caller does not type one.
ALTER TABLE divisions ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE product_categories ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE user_division_members ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE doctor_division_coverage ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE chemist_division_coverage ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE stockist_divisions ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$ALTER TABLE division_events ALTER COLUMN id SET DEFAULT gen_random_uuid();$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_code(p_company uuid, p_name text, p_except uuid) RETURNS text
LANGUAGE plpgsql AS $fn$
DECLARE letters text; base text; candidate text; n integer;
BEGIN
  letters := upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z]', '', 'g'));
  IF letters = '' THEN letters := 'DIV'; END IF;
  base := substring(letters from 1 for 4);
  candidate := base;
  IF NOT EXISTS (
    SELECT 1 FROM divisions d
    WHERE d.company_id = p_company AND d.code = candidate
      AND (p_except IS NULL OR d.id <> p_except)
  ) THEN
    RETURN candidate;
  END IF;
  FOR n IN 2..99 LOOP
    candidate := substring(base from 1 for 3) || n::text;
    IF NOT EXISTS (
      SELECT 1 FROM divisions d
      WHERE d.company_id = p_company AND d.code = candidate
        AND (p_except IS NULL OR d.id <> p_except)
    ) THEN
      RETURN candidate;
    END IF;
  END LOOP;
  PERFORM division_fail('DIVISION_CODE_TAKEN');
  RETURN NULL;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_event(
  p_company uuid, p_kind text, p_actor uuid,
  p_user uuid, p_product uuid, p_doctor uuid, p_chemist uuid, p_stockist uuid,
  p_from uuid, p_to uuid
) RETURNS uuid LANGUAGE plpgsql AS $fn$
DECLARE v_id uuid := gen_random_uuid();
BEGIN
  INSERT INTO division_events (
    id, company_id, kind, actor_id, subject_user_id, product_id, doctor_id, chemist_id, stockist_id,
    from_division_id, to_division_id
  ) VALUES (
    v_id, p_company, p_kind, p_actor, p_user, p_product, p_doctor, p_chemist, p_stockist, p_from, p_to
  );
  RETURN v_id;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_create(p_actor uuid, p_code text, p_name text) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := gen_random_uuid(); adm uuid; v_code text;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM pg_advisory_xact_lock(hashtext(c::text), hashtext('division-code'));
  v_code := division_code(c, p_name, NULL);
  BEGIN
    INSERT INTO divisions (id, company_id, code, name, active, signup_open)
    VALUES (v_id, c, v_code, p_name, true, false);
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
DECLARE c uuid; n integer := 0; v_code text;
BEGIN
  c := division_assert_admin(p_actor);
  PERFORM pg_advisory_xact_lock(hashtext(c::text), hashtext('division-code'));
  v_code := division_code(c, p_name, p_division);
  BEGIN
    UPDATE divisions SET name = p_name, code = v_code, updated_at = now()
    WHERE id = p_division AND company_id = c AND deleted_at IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN unique_violation THEN
    PERFORM division_fail('DIVISION_CODE_TAKEN');
  END;
  IF n = 0 THEN PERFORM division_fail('DIVISION_NOT_FOUND'); END IF;
  PERFORM division_event(c, 'rename', p_actor, NULL, NULL, NULL, NULL, NULL, NULL, p_division);
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_cover_doctor(p_actor uuid, p_doctor uuid, p_division uuid, p_territory uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := gen_random_uuid();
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
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_cover_chemist(p_actor uuid, p_chemist uuid, p_division uuid, p_territory uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := gen_random_uuid();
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
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_link_stockist(p_actor uuid, p_stockist uuid, p_division uuid) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; v_id uuid := gen_random_uuid();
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
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_fold_into_one(p_company uuid, p_code text, p_name text) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE keeper uuid; old record; cat uuid;
BEGIN
  IF (SELECT count(*) FROM divisions WHERE company_id = p_company AND deleted_at IS NULL) < 2 THEN
    SELECT id INTO keeper FROM divisions WHERE company_id = p_company AND deleted_at IS NULL LIMIT 1;
    RETURN keeper;
  END IF;
  SELECT id INTO keeper FROM divisions WHERE company_id = p_company AND code = p_code AND deleted_at IS NULL;
  IF keeper IS NULL THEN
    INSERT INTO divisions (id, company_id, code, name, active, signup_open)
    VALUES (gen_random_uuid(), p_company, p_code, p_name, true, true)
    RETURNING id INTO keeper;
  END IF;
  FOR old IN
    SELECT id, code, name FROM divisions
    WHERE company_id = p_company AND deleted_at IS NULL AND id <> keeper
  LOOP
    SELECT id INTO cat FROM product_categories
    WHERE company_id = p_company AND code = old.code AND deleted_at IS NULL;
    IF cat IS NULL THEN
      INSERT INTO product_categories (company_id, code, name)
      VALUES (p_company, old.code, old.name)
      RETURNING id INTO cat;
    END IF;
    UPDATE products SET category_id = cat, division_id = keeper, updated_at = now()
    WHERE company_id = p_company AND division_id = old.id AND deleted_at IS NULL;
    UPDATE divisions SET deleted_at = now(), active = false, updated_at = now() WHERE id = old.id;
  END LOOP;
  INSERT INTO user_division_members (company_id, user_id, division_id)
  SELECT p_company, u.id, keeper FROM users u
  WHERE u.company_id = p_company AND u.deleted_at IS NULL AND u.status = 'active'
    AND NOT EXISTS (
      SELECT 1 FROM user_division_members m
      WHERE m.user_id = u.id AND m.ended_on IS NULL AND m.deleted_at IS NULL
    );
  INSERT INTO doctor_division_coverage (company_id, doctor_id, division_id, territory_id)
  SELECT p_company, d.id, keeper, d.territory_id FROM doctors d
  WHERE d.company_id = p_company AND d.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM doctor_division_coverage x
      WHERE x.doctor_id = d.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  INSERT INTO chemist_division_coverage (company_id, chemist_id, division_id, territory_id)
  SELECT p_company, d.id, keeper, d.territory_id FROM chemists d
  WHERE d.company_id = p_company AND d.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM chemist_division_coverage x
      WHERE x.chemist_id = d.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  INSERT INTO stockist_divisions (company_id, stockist_id, division_id)
  SELECT p_company, s.id, keeper FROM stockists s
  WHERE s.company_id = p_company AND s.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM stockist_divisions x
      WHERE x.stockist_id = s.id AND x.division_id = keeper AND x.ended_on IS NULL AND x.deleted_at IS NULL
    );
  UPDATE divisions SET signup_open = true, active = true, closed_at = NULL, name = p_name, updated_at = now()
  WHERE id = keeper;
  RETURN keeper;
END $fn$;$ariforce_stmt$;
  EXECUTE $ariforce_stmt$CREATE OR REPLACE FUNCTION division_adopt(p_actor uuid, p_code text, p_name text) RETURNS uuid
LANGUAGE plpgsql AS $fn$
DECLARE c uuid; keeper uuid; old record; cat uuid;
BEGIN
  c := division_assert_admin(p_actor);
  SELECT id INTO keeper FROM divisions WHERE company_id = c AND code = p_code AND deleted_at IS NULL;
  IF keeper IS NULL THEN
    SELECT id INTO keeper FROM divisions WHERE company_id = c AND name = p_name AND deleted_at IS NULL;
  END IF;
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
  EXECUTE $ariforce_stmt$DO $assign$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT id, company_id, name FROM divisions
    WHERE deleted_at IS NULL AND code !~ '^[A-Z]{3,4}[0-9]?$'
    ORDER BY company_id, created_at, id
  LOOP
    UPDATE divisions
    SET code = division_code(company_id, name, id), updated_at = now()
    WHERE id = r.id;
  END LOOP;
END $assign$;$ariforce_stmt$;
  INSERT INTO public.ariforce_migrations (name) VALUES ('0093_division_codes');
END
$ariforce_migration$;
COMMIT;
