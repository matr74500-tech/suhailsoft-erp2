# Import roadmap

- [x] Inspect the GitHub repository safely and copy the application source.
- [x] Enable Lovable Cloud and add the app's missing packages.
- [x] Apply the 76 source database migrations (grouped into 16 files) and confirm the schema matches the source.
- [x] Verify the build, tests, every screen signed in, and one create/reload flow.
- [x] Owner decided: sign-up keeps email confirmation; admins add staff by username.
- [ ] Owner provides existing records and user exports (waiting on the owner).
- [x] /admin/inventory, sales reports and offline conflict checks read products through the permission-aware lookup.

# Full function check (Dec 8)

- [x] Opened all 71 screens signed in; no failed requests or page errors.
- [x] Exercised every database operation the screens call; fixed the ones that failed at run time (sale draft/post, returns, cash shifts, daily close, opening balances, vouchers, purchase orders, suppliers).
- [x] Rewired quick sale, POS, detailed invoice, order/quotation conversion, sales returns, sales customers, expense delete and price categories onto the permission-checked operations.
- [x] Checked in the browser: product with opening stock, purchase, stocktake, transfer, quick sale, POS sale, detailed invoice, main sales screen, sales return, supplier, customer, voucher, expense, price category, journal entry, cash shift.
- [x] Removed the check's test data and reset numbering and settings.
- [ ] Not checked: barcode camera scanning, Excel/PDF/CSV exports and imports, backup and restore, offline replay, label/catalog printing, cash AI analysis, adding staff users, Android build.
- [ ] Sales reference number, sales rep and due date on the detailed invoice are kept in the notes only (the save operation has no fields for them); needs a decision if they must be stored separately.

# Import into this project (Dec 8, second import)

- [x] Copied app source from the uploaded ZIP; enabled Lovable Cloud.
- [x] Re-applied all 29 database migrations verbatim.
- [x] Installed packages from the source package.json.
- [x] Typecheck clean; sign-in screen loads with no errors.
- [ ] Owner creates the first account (becomes admin) and checks screens signed in.

# Hardening & UX Improvements (completed)

- [x] Revoked unnecessary `anon` table/sequence grants in `public` via `drizzle/migrations/0059_revoke_anon_table_grants.sql` without dropping existing RLS policies.
- [x] Removed `as never` casts in `src/routes/wallets.tsx` and `src/routes/cash.tsx`, and replaced the stale `BranchTableClient` cast in `src/lib/branches.ts` with generated `Tables<"branches">`.
- [x] Added the Reconciliation Dashboard route (`/accounting/reconciliation`) backed by `reconciliation_runs` and `run_reconciliation`, permission-scoped to `pages.accounting` + `actions.reports.view`.
- [x] Generated PWA PNG icons (`192x192`, `512x512`, `maskable`, `apple-touch-icon.png`) and updated `vite.config.ts` manifest and `__root.tsx` head links.
- [x] Added mobile/tablet sticky total and checkout bar in `/sales/pos` and `/sales/quick` (active branch switcher already present in `AppShell`).
- [x] Stabilized `src/test/admin-inventory-stock.test.tsx` timeouts for parallel test runs.

# Remaining Owner Decisions & Hardware Checks

- [ ] Confirm removal of 19 empty `testuser_*` accounts (7 with `admin` role, 0 invoices/vouchers/shifts/stock movements).
- [ ] Optional: enable `pg_cron` (1.6.4 available) in Supabase Dashboard for nightly automated reconciliation.
- [ ] Decide production hosting target (Vercel vs Cloudflare Workers Nitro default) and AI gateway usage outside Lovable (`@lovable.dev/ai-gateway`).
- [ ] Set `ERP_ANDROID_URL` HTTPS origin when building the Android Capacitor wrapper.
- [ ] Decide whether `reference_no`, `sales_rep`, and `due_date` need dedicated columns in the detailed invoice save RPC.
- [ ] Incrementally split oversized route files (`sales.tsx`, `account_statements.tsx`, `sales/invoice.tsx`, `sales/pos.tsx`, `sales/quick.tsx`, `customers.tsx`).
- [ ] Verify hardware/external flows on device (camera barcode scanner, Excel/PDF/CSV import/export, backup/restore, label/catalog printing, offline replay).
