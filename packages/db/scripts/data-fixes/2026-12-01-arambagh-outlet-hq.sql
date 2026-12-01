-- ONE-OFF DATA FIX, run by lead as DB owner, not a migration. DO NOT run from the app or CI.
--
-- HQ-DURGAPUR-ARAMBAGH was moved under Burdwan BMCH. Doctors and chemists kept Durgapur as
-- territory_id. Point them at the territory's current headquarters. Idempotent.
BEGIN;
SELECT set_config(
  'app.current_company_id',
  (SELECT company_id::text FROM territories WHERE code = 'HQ-DURGAPUR-ARAMBAGH' AND deleted_at IS NULL LIMIT 1),
  true
);

UPDATE doctors AS outlet
SET territory_id = parent.id
FROM territories AS town
JOIN territories AS parent ON parent.id = town.parent_id
WHERE outlet.local_territory_id = town.id
  AND town.code = 'HQ-DURGAPUR-ARAMBAGH'
  AND town.deleted_at IS NULL
  AND parent.level = 'headquarter'
  AND parent.deleted_at IS NULL
  AND outlet.deleted_at IS NULL
  AND outlet.territory_id IS DISTINCT FROM parent.id;

UPDATE chemists AS outlet
SET territory_id = parent.id
FROM territories AS town
JOIN territories AS parent ON parent.id = town.parent_id
WHERE outlet.local_territory_id = town.id
  AND town.code = 'HQ-DURGAPUR-ARAMBAGH'
  AND town.deleted_at IS NULL
  AND parent.level = 'headquarter'
  AND parent.deleted_at IS NULL
  AND outlet.deleted_at IS NULL
  AND outlet.territory_id IS DISTINCT FROM parent.id;

COMMIT;
