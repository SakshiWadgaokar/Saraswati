-- ============================================================================
-- Migration: Sync invoice permissions (idempotent, non-destructive)
-- Ensures Owner (SUPER_ADMIN) and Accountant can generate invoices on databases
-- where `prisma:seed` has not been re-run after the admin portal enhancements.
-- ============================================================================

INSERT INTO "permissions" ("id", "code", "module", "description", "created_at")
VALUES
  (gen_random_uuid()::text, 'invoices:generate', 'invoices', 'Permission to generate invoices', NOW()),
  (gen_random_uuid()::text, 'invoices:edit', 'invoices', 'Permission to edit invoices and payment entries', NOW()),
  (gen_random_uuid()::text, 'purchases:accept', 'purchases', 'Permission to accept purchase orders', NOW())
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id", "granted_at")
SELECT r.id, p.id, NOW()
FROM "roles" r
JOIN "permissions" p ON p.code IN ('invoices:generate', 'invoices:edit')
WHERE r.code IN ('SUPER_ADMIN', 'ACCOUNTANT')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
