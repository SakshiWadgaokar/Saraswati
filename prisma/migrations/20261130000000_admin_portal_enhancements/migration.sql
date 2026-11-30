-- ============================================================================
-- Migration: Admin Portal Enhancements (Non-destructive, preserves all data)
-- ============================================================================

-- 1. CreateEnum: EmployeeCategory
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'EmployeeCategory') THEN
    CREATE TYPE "EmployeeCategory" AS ENUM ('OFFICE_STAFF', 'FACTORY_STAFF');
  END IF;
END $$;

-- 2. AlterEnum: PurchaseOrderStatus (add new workflow stages)
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'PENDING_ACCEPTANCE';
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'ACCEPTED';
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'IN_TRANSIT';
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'UNDER_VERIFICATION';
ALTER TYPE "PurchaseOrderStatus" ADD VALUE IF NOT EXISTS 'COMPLETED';

-- 3. AlterTable: users (Automatic Profile Setup)
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "designation" VARCHAR(100),
  ADD COLUMN IF NOT EXISTS "profile_picture" TEXT,
  ADD COLUMN IF NOT EXISTS "profile_completed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "profile_completed_at" TIMESTAMP(3);

-- 4. AlterTable: employees (Office Staff vs Factory Staff)
ALTER TABLE "employees"
  ADD COLUMN IF NOT EXISTS "employee_category" "EmployeeCategory" NOT NULL DEFAULT 'FACTORY_STAFF';

CREATE INDEX IF NOT EXISTS "employees_employee_category_status_idx"
  ON "employees"("employee_category", "status");

-- 5. AlterTable: items (Optional SKU and Product Code for Raw Materials)
ALTER TABLE "items"
  ALTER COLUMN "sku" DROP NOT NULL;

ALTER TABLE "items"
  ADD COLUMN IF NOT EXISTS "product_code" VARCHAR(60);

-- 6. AlterTable: suppliers (Supply Categories)
ALTER TABLE "suppliers"
  ADD COLUMN IF NOT EXISTS "supply_categories" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 7. AlterTable: purchase_orders (Acceptance, Warehouse Workflow, PDF fields)
ALTER TABLE "purchase_orders"
  ADD COLUMN IF NOT EXISTS "payment_terms" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "delivery_details" TEXT,
  ADD COLUMN IF NOT EXISTS "discrepancy_notes" TEXT,
  ADD COLUMN IF NOT EXISTS "cancellation_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "accepted_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "accepted_by_role" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "accepted_by_name" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "accepted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "dispatched_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "received_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "verified_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "verified_by_name" VARCHAR(120),
  ADD COLUMN IF NOT EXISTS "verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "completed_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP(3);

-- 8. CreateTable: purchase_order_status_history
CREATE TABLE IF NOT EXISTS "purchase_order_status_history" (
    "id" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "from_status" VARCHAR(40),
    "to_status" VARCHAR(40) NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "performed_by_id" TEXT NOT NULL,
    "performed_by_name" VARCHAR(120),
    "performed_by_role" VARCHAR(50),
    "notes" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_status_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "purchase_order_status_history_purchase_order_id_created_at_idx"
  ON "purchase_order_status_history"("purchase_order_id", "created_at");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'purchase_order_status_history_purchase_order_id_fkey'
  ) THEN
    ALTER TABLE "purchase_order_status_history"
      ADD CONSTRAINT "purchase_order_status_history_purchase_order_id_fkey"
      FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 9. AlterTable: goods_receipts (Material Verification & Discrepancy Tracking)
ALTER TABLE "goods_receipts"
  ADD COLUMN IF NOT EXISTS "verification_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "verified_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "verified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "discrepancy_notes" TEXT;

-- 10. AlterTable: sales_invoices (Credit Amount, Finalization & Revision Controls)
ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "credit_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "is_finalized" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "finalized_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "finalized_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "revision_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "last_revised_by_id" TEXT,
  ADD COLUMN IF NOT EXISTS "last_revised_at" TIMESTAMP(3);

-- Sync initial credit_amount for existing unpaid/partially paid invoices
UPDATE "sales_invoices"
SET "credit_amount" = "outstanding_amount"
WHERE "credit_amount" = 0 AND "outstanding_amount" > 0 AND "status" <> 'VOID';

-- 11. CreateTable: sales_invoice_revisions
CREATE TABLE IF NOT EXISTS "sales_invoice_revisions" (
    "id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "before_snapshot" JSONB NOT NULL,
    "after_snapshot" JSONB NOT NULL,
    "revised_by_id" TEXT NOT NULL,
    "revised_by_name" VARCHAR(120),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_invoice_revisions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "sales_invoice_revisions_invoice_id_revision_number_idx"
  ON "sales_invoice_revisions"("invoice_id", "revision_number");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'sales_invoice_revisions_invoice_id_fkey'
  ) THEN
    ALTER TABLE "sales_invoice_revisions"
      ADD CONSTRAINT "sales_invoice_revisions_invoice_id_fkey"
      FOREIGN KEY ("invoice_id") REFERENCES "sales_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- 12. Idempotent Data Migration: Initialize Opening Stock = 10 ONLY for active items with NO existing stock balance
DO $$
DECLARE
  v_loc_id TEXT;
  v_actor_id TEXT;
  v_item RECORD;
  v_txn_no TEXT;
BEGIN
  SELECT id INTO v_loc_id
  FROM "stock_locations"
  WHERE "is_active" = true
  ORDER BY CASE WHEN "location_type" = 'MAIN_WAREHOUSE' THEN 0 ELSE 1 END, "created_at" ASC
  LIMIT 1;

  SELECT id INTO v_actor_id
  FROM "users"
  ORDER BY "created_at" ASC
  LIMIT 1;

  IF v_loc_id IS NOT NULL AND v_actor_id IS NOT NULL THEN
    FOR v_item IN
      SELECT i.id, i.standard_cost
      FROM "items" i
      WHERE i.is_active = true
        AND NOT EXISTS (
          SELECT 1 FROM "inventory_balances" ib WHERE ib.item_id = i.id
        )
    LOOP
      INSERT INTO "inventory_balances" (
        "id", "item_id", "location_id", "quantity_on_hand", "quantity_reserved", "average_unit_cost", "updated_at"
      ) VALUES (
        gen_random_uuid()::text, v_item.id, v_loc_id, 10.0000, 0.0000, COALESCE(v_item.standard_cost, 0), NOW()
      )
      ON CONFLICT ("item_id", "location_id") DO NOTHING;

      v_txn_no := 'TXN-OPEN10-' || SUBSTRING(REPLACE(v_item.id, '-', ''), 1, 16);
      INSERT INTO "inventory_transactions" (
        "id", "transaction_no", "item_id", "dest_location_id", "transaction_type",
        "quantity", "unit_cost", "total_cost", "balance_after",
        "reference_type", "reason", "performed_by_id", "approved_by_id",
        "transaction_date", "created_at"
      ) VALUES (
        gen_random_uuid()::text, v_txn_no, v_item.id, v_loc_id, 'OPENING_STOCK',
        10.0000, COALESCE(v_item.standard_cost, 0), ROUND((10 * COALESCE(v_item.standard_cost, 0))::numeric, 2), 10.0000,
        'OpeningStockInit', 'Initial opening stock configuration (10 units)', v_actor_id, v_actor_id,
        NOW(), NOW()
      )
      ON CONFLICT ("transaction_no") DO NOTHING;
    END LOOP;
  END IF;
END $$;

-- 13. Seed new permissions & map to authorized roles for existing databases
INSERT INTO "permissions" ("id", "code", "module", "description", "created_at")
VALUES
  (gen_random_uuid()::text, 'purchases:accept', 'purchases', 'Permission to accept purchase orders', NOW()),
  (gen_random_uuid()::text, 'invoices:edit', 'invoices', 'Permission to edit invoices and payment entries', NOW())
ON CONFLICT ("code") DO NOTHING;

-- Grant purchases:accept to SUPER_ADMIN, ADMIN_MANAGER, ACCOUNTANT, INVENTORY_MANAGER
INSERT INTO "role_permissions" ("role_id", "permission_id", "granted_at")
SELECT r.id, p.id, NOW()
FROM "roles" r
JOIN "permissions" p ON p.code = 'purchases:accept'
WHERE r.code IN ('SUPER_ADMIN', 'ADMIN_MANAGER', 'ACCOUNTANT', 'INVENTORY_MANAGER')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Grant invoices:edit to SUPER_ADMIN and ACCOUNTANT
INSERT INTO "role_permissions" ("role_id", "permission_id", "granted_at")
SELECT r.id, p.id, NOW()
FROM "roles" r
JOIN "permissions" p ON p.code = 'invoices:edit'
WHERE r.code IN ('SUPER_ADMIN', 'ACCOUNTANT')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Seed default Bank & UPI settings keys if absent
INSERT INTO "system_settings" ("key", "value", "description", "updated_at")
VALUES
  ('bankAccountHolderName', '""'::jsonb, 'Company bank account holder name displayed on invoices', NOW()),
  ('bankName', '""'::jsonb, 'Company bank name displayed on invoices', NOW()),
  ('bankAccountNumber', '""'::jsonb, 'Company bank account number displayed on invoices', NOW()),
  ('bankIfscCode', '""'::jsonb, 'Company bank IFSC code displayed on invoices', NOW()),
  ('bankBranch', '""'::jsonb, 'Company bank branch displayed on invoices', NOW()),
  ('upiId', '""'::jsonb, 'Company UPI payment ID for dynamic invoice QR code', NOW()),
  ('upiPayeeName', '""'::jsonb, 'UPI payee display name (defaults to Business Name)', NOW())
ON CONFLICT ("key") DO NOTHING;
