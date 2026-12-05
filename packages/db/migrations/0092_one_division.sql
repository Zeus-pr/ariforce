-- GENERATED from packages/db/drizzle/0092_one_division.sql by scripts/sql-files.ts. Do not edit.
-- Apply in filename order. Safe to re-run: skipped if already recorded in public.ariforce_migrations.
BEGIN;
SET LOCAL search_path = public, extensions;
CREATE TABLE IF NOT EXISTS public.ariforce_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.ariforce_migrations ENABLE ROW LEVEL SECURITY;
DO $ariforce_migration$
BEGIN
  IF EXISTS (SELECT 1 FROM public.ariforce_migrations WHERE name = '0092_one_division') THEN
    RAISE NOTICE 'skip 0092_one_division (already applied)';
    RETURN;
  END IF;
  EXECUTE $ariforce_stmt$-- Therapy folders that were stored as divisions become product categories.
-- A company that still has several of them is folded into one field force.
CREATE OR REPLACE FUNCTION division_fold_into_one(p_company uuid, p_code text, p_name text) RETURNS uuid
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
    VALUES (extensions.gen_random_uuid(), p_company, p_code, p_name, true, true)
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
  EXECUTE $ariforce_stmt$DO $fold$
DECLARE c record; code text; label text;
BEGIN
  FOR c IN SELECT id, slug, name FROM companies LOOP
    IF (SELECT count(*) FROM divisions WHERE company_id = c.id AND deleted_at IS NULL) < 2 THEN
      CONTINUE;
    END IF;
    code := upper(regexp_replace(c.slug, '[^a-zA-Z0-9]+', '_', 'g'));
    label := CASE WHEN c.slug = 'arighna' THEN 'Arighna' ELSE c.name END;
    PERFORM division_fold_into_one(c.id, code, label);
  END LOOP;
END $fold$;$ariforce_stmt$;
  INSERT INTO public.ariforce_migrations (name) VALUES ('0092_one_division');
END
$ariforce_migration$;
COMMIT;
