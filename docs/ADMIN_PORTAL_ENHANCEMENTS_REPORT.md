# Admin Portal Enhancements — Implementation Report

Date: 2026-11-30

## Status at a glance

| # | Requirement | Status |
|---|---|---|
| 2 | Order management RBAC (Owner full, Accountant read + financials, Dealer own only) | Done — service-level dealer scoping in orders/finance services |
| 3 | Invoice management: payments, credit, status auto-calc, revisions, audit, bank details, dynamic UPI QR | Done |
| 4 | Automatic profile setup after first login | Done |
| 5 | Dashboard inventory + accountant graphs with date filters | Done (real DB queries in `analytics.service.ts`) |
| 6 | Opening stock = 10 for items with no stock record | Done in migration (idempotent; existing balances untouched) |
| 7 | Remove GST percentage square | Done in UI; GST calculations, CGST/SGST/IGST split and invoice tax columns kept |
| 8 | Raw material SKU / Product Code optional | Done (frontend, Zod, service, DB constraint) |
| 9 | PO + employee edit/delete with safe soft-delete/cancel | Done |
| 10 | Supplier supply categories (multi) | Done — listing, profile, PO selection |
| 11 | Searchable multi-material PO picker with live totals | Done |
| 12 | PO PDF (preview + download) | Done |
| 13 | Warehouse single Action column + 7-step workflow | Done |
| 14 | PO acceptance by Owner/Admin, Accountant or Inventory Manager | Done — backend role check + row lock |
| 15 | Office Staff / Factory Staff categories | Done |

## Database changes

Migrations (all additive and idempotent, no data is deleted):

1. `prisma/migrations/20261130000000_admin_portal_enhancements/migration.sql`
   - Enum `EmployeeCategory` (`OFFICE_STAFF`, `FACTORY_STAFF`).
   - `PurchaseOrderStatus` adds `PENDING_ACCEPTANCE`, `ACCEPTED`, `IN_TRANSIT`, `UNDER_VERIFICATION`, `COMPLETED`.
   - `users`: `designation`, `profile_picture`, `profile_completed`, `profile_completed_at`.
   - `employees`: `employee_category` (default `FACTORY_STAFF`) + index.
   - `items`: `sku` now nullable; new `product_code`.
   - `suppliers`: `supply_categories TEXT[]`.
   - `purchase_orders`: payment terms, delivery details, discrepancy, cancellation reason, accepted-by (id/role/name/at), dispatched/received/verified/completed timestamps and actors, `deleted_at`.
   - New table `purchase_order_status_history` (FK → purchase_orders).
   - `goods_receipts`: verification status, verifier, discrepancy notes.
   - `sales_invoices`: `credit_amount`, finalization fields, `revision_number`, last-revised fields; `credit_amount` back-filled from outstanding amount.
   - New table `sales_invoice_revisions` (before/after JSON snapshots, FK → sales_invoices).
   - Opening stock of 10 units (plus an `OPENING_STOCK` ledger transaction) only for active items that have **no** `inventory_balances` row.
   - Permissions `purchases:accept` and `invoices:edit` with role grants; bank / UPI keys in `system_settings`.
2. `prisma/migrations/20261130000001_sync_invoice_permissions/migration.sql` (new in this pass)
   - Ensures `invoices:generate` / `invoices:edit` exist and are granted to `SUPER_ADMIN` and `ACCOUNTANT` without needing to re-run the seed.

## APIs added or updated

Purchasing (`/purchasing`)
- `PATCH /purchase-orders/:id` edit (only before receiving).
- `DELETE /purchase-orders/:id` hard delete for un-processed drafts, otherwise cancel (soft).
- `POST /purchase-orders/:id/cancel`.
- `POST /purchase-orders/:id/accept` — `purchases:accept` + role check (SUPER_ADMIN, ADMIN_MANAGER, ACCOUNTANT, INVENTORY_MANAGER); `SELECT … FOR UPDATE` lock prevents double acceptance; records user id, role, name, time.
- `POST /purchase-orders/:id/status` — now restricted to valid manual transitions (see below).
- `POST /purchase-orders/:id/receipts` (GRN), `/verify`, `/complete` — completion requires at least one GRN **and** verification.
- Supplier CRUD accepts `supplyCategories`.

Finance (`/finance`)
- `GET /invoices/:id/qr` — UPI URI `upi://pay?pa=…&pn=…&am=<outstanding>&cu=INR&tn=Invoice …&tr=<invoice no>`; disabled for VOID or fully paid invoices and when UPI ID is invalid.
- `PATCH /invoices/:id` — revision with mandatory reason, before/after snapshot, ledger adjustment entries; finalized totals editable only by Owner.
- `POST /invoices/:id/finalize`, `POST /invoices/:id/void`.

Documents (`/documents`)
- `GET /purchase-orders/:poId/pdf` — PO PDF with logo, company/supplier details, lines, GST, totals, payment terms, delivery details, signature block.
- Invoice PDF includes bank account block and UPI QR.

Analytics (`/analytics`)
- `GET /inventory-dashboard`, `GET /finance-dashboard` with `range` / date filters.

Auth / Employees
- `PATCH /auth/profile` marks `profile_completed` once; `/auth/me` returns the flag.
- Employees list filters: `employeeCategory`, `department`, `designation`, `status`; delete deactivates when history exists.

## Changes made in this pass

- `apps/api/src/modules/purchasing/purchasing.service.ts` — `updatePurchaseOrderStatus` now enforces a transition map
  (`DRAFT→PENDING_ACCEPTANCE`, `ACCEPTED/ISSUED→IN_TRANSIT`, `RECEIVED/PARTIALLY_RECEIVED→UNDER_VERIFICATION`,
  `RECEIVED/UNDER_VERIFICATION→COMPLETED` with GRN + verification checks). Receiving, cancellation and reverting
  a completed PO can no longer be done through the generic status endpoint.
- `apps/api/src/modules/inventory/inventory.service.ts` — editing a non-raw-material item can no longer clear its SKU.
- New migration `20261130000001_sync_invoice_permissions`.

## Role permissions

| Capability | Owner (SUPER_ADMIN) | Admin Manager | Accountant | Inventory Manager | Dealer |
|---|---|---|---|---|---|
| View orders | All | All | All (with financials) | All | Own only |
| Generate / edit invoices | Yes (incl. finalized) | — | Yes (not finalized totals) | — | View own only |
| Accept PO | Yes | Yes | Yes | Yes | No |
| Receive / verify / complete PO | Yes | Yes | — | Yes | No |

## Testing results

- `tsc --noEmit` for `apps/api` and `apps/web`: pass.
- `jest` (API unit): 6 suites / 27 tests pass, including `enhancements.spec.ts` (RBAC matrix, optional SKU, IFSC/UPI validation, PDF rendering).
- `next build` / `nest build`: not completed in this environment. `nest build` failed because the sandbox can't delete the old `dist` folder (EPERM), and `next build` hung for more than 30 minutes and was stopped. Both apps pass a strict `tsc --noEmit`. Run both builds on your machine or in CI.

## Unresolved / needs action

1. **Migrations have not been applied to Neon from this machine** — there is no `.env` / `DATABASE_URL` in the repository. Run `npm run prisma:migrate:deploy` with the Neon connection string, then `npm run prisma:generate`.
2. End-to-end tests (`npm run test:e2e`) need a live database and were not run.
3. Company bank details and UPI ID are empty by default; fill them in **Admin → Settings** or the invoice QR stays disabled.
4. Existing users have `profile_completed = false`, so each will see the profile setup page once on next login.
5. There is no version history in this folder (not a git repo), so the removed GST "square" could not be compared against the original screen.
