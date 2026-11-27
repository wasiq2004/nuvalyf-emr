-- Aggregate views for the operations console.
--
-- Owned by the migration role, so they can count across clinics, but they
-- expose counts only - never a row of clinic data. medflow_platform is granted
-- SELECT on these views (security.sql) and nothing in schema "app".
--
-- Recreated on every migrate; extend as new clinic tables appear.

DROP VIEW IF EXISTS platform.clinic_usage;
DROP VIEW IF EXISTS platform.clinic_role_usage;
DROP VIEW IF EXISTS platform.current_clinic_seat_limits;

CREATE VIEW platform.clinic_usage AS
SELECT
  c.id AS clinic_id,
  (SELECT count(*) FROM app.users u WHERE u.clinic_id = c.id)::int AS staff_total,
  (SELECT count(*) FROM app.users u WHERE u.clinic_id = c.id AND u.status = 'active')::int AS staff_active,
  (SELECT max(u.last_login_at) FROM app.users u WHERE u.clinic_id = c.id) AS last_activity_at
FROM platform.clinics c;

-- Active staff accounts per clinic and role, for account limits (counts only).
CREATE VIEW platform.clinic_role_usage AS
SELECT u.clinic_id, r.key AS role_key, count(DISTINCT u.id)::int AS active_users
FROM app.users u
JOIN app.user_roles ur ON ur.user_id = u.id
JOIN app.roles r ON r.id = ur.role_id
WHERE u.status = 'active'
GROUP BY u.clinic_id, r.key;

-- The signed-in clinic's account limits: its own limit for a role if the
-- platform set one, otherwise its plan's. Filtered to the clinic in the
-- session (the same setting row-level security uses), so the clinic role,
-- which may read only this view, never sees another clinic's limits.
CREATE VIEW platform.current_clinic_seat_limits WITH (security_barrier = true) AS
SELECT k.role_key,
       CASE WHEN cl.role_key IS NOT NULL THEN cl.max_users ELSE pl.max_users END AS max_users
FROM platform.clinics c
CROSS JOIN LATERAL (
  SELECT p.role_key FROM platform.plan_seat_limits p WHERE p.plan_id = c.plan_id
  UNION
  SELECT o.role_key FROM platform.clinic_seat_limits o WHERE o.clinic_id = c.id
) k
LEFT JOIN platform.plan_seat_limits pl ON pl.plan_id = c.plan_id AND pl.role_key = k.role_key
LEFT JOIN platform.clinic_seat_limits cl ON cl.clinic_id = c.id AND cl.role_key = k.role_key
WHERE c.id = nullif(current_setting('app.clinic_id', true), '')::uuid;
