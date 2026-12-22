#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
pg_bin=${POSTGRES_BIN_DIR:-$(pg_config --bindir)}
for command in initdb pg_ctl psql; do
  if [[ ! -x "$pg_bin/$command" ]]; then
    printf 'PostgreSQL server tools are missing from %s; set POSTGRES_BIN_DIR.\n' "$pg_bin" >&2
    exit 1
  fi
done

# Always create an isolated cluster; never use a supplied connection string.
scratch=$(mktemp -d /tmp/erp-cash-shift.XXXXXX)
clean_up() {
  local status=$?
  if ((status != 0)); then
    for log in init.log server.log; do
      if [[ -f "$scratch/$log" ]]; then tail -20 "$scratch/$log" >&2; fi
    done
  fi
  env -i PATH="$PATH" "$pg_bin/pg_ctl" -D "$scratch/data" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf -- "$scratch"
}
trap clean_up EXIT

env -i PATH="$PATH" "$pg_bin/initdb" -D "$scratch/data" -U shift_smoke \
  --auth-local=trust --auth-host=reject --no-locale --encoding=UTF8 >"$scratch/init.log" 2>&1
env -i PATH="$PATH" "$pg_bin/pg_ctl" -D "$scratch/data" -l "$scratch/server.log" \
  -o "-k $scratch -c listen_addresses='' -c wal_level=logical" -w start

db() {
  env -i PATH="$PATH" "$pg_bin/psql" -X --set=ON_ERROR_STOP=1 \
    --host="$scratch" --username=shift_smoke --dbname=postgres "$@"
}

# Minimal local Supabase schema needed by the repository's migrations.
db <<'SQL'
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE PUBLICATION supabase_realtime;
SQL

node --input-type=module -e '
  import { readFileSync } from "node:fs";
  const { entries } = JSON.parse(readFileSync("drizzle/migrations/meta/_journal.json", "utf8"));
  for (const { tag } of entries) console.log(tag);
' >"$scratch/journal"
while IFS= read -r migration; do
  if ! db --single-transaction --file="drizzle/migrations/$migration.sql" >"$scratch/migration.log" 2>&1; then
    cat "$scratch/migration.log" >&2
    exit 1
  fi
done <"$scratch/journal"

for migration in drizzle/migrations/{0042,0050,0051,0053,0054}_*.sql; do
  db --single-transaction --file="$migration"
done
# The release can be retried without redefining an unknown server implementation.
db --single-transaction --file=drizzle/migrations/0050_fix_post_return_return_validation.sql
db --single-transaction --file=drizzle/migrations/0053_allow_cash_sale_excess.sql
db --single-transaction --file=drizzle/migrations/0054_allow_named_cash_excess.sql
db --file=tests/sql/cash-shift-smoke.sql
db --file=tests/sql/sales-named-cash-excess.sql
# The wallet/split migrations target a separate legacy accounting schema.
# Supply only the wallet setup and allocation relation used by the active trigger.
sed '/^UPDATE public.account_mappings/,$d' db/migrations/001_phase1_electronic_wallets.sql | db --single-transaction
db --file=tests/sql/sales-payment-fixture.sql
# A customized server implementation must not be overwritten by 0055.
db -c "CREATE FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid) RETURNS void LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'custom'; END \$\$;"
if db --single-transaction --file=drizzle/migrations/0055_allow_electronic_and_split_excess.sql >"$scratch/guard.log" 2>&1; then
  printf '0055 unexpectedly accepted an unknown payment implementation.\n' >&2
  exit 1
fi
if ! grep -q 'Review the deployed post_sale_with_payments' "$scratch/guard.log"; then
  cat "$scratch/guard.log" >&2
  exit 1
fi
db -c 'DROP FUNCTION public.post_sale_with_payments(uuid,jsonb,uuid)'
sed -n '/^CREATE OR REPLACE FUNCTION public.post_sale_with_payments/,/^END \$\$; GRANT /p' db/migrations/002_split_payment_allocations.sql | db --single-transaction
db --single-transaction --file=drizzle/migrations/0055_allow_electronic_and_split_excess.sql
db --single-transaction --file=drizzle/migrations/0055_allow_electronic_and_split_excess.sql
# Earlier releases remain safe to replay after subsequent migrations.
db --single-transaction --file=drizzle/migrations/0053_allow_cash_sale_excess.sql
db --single-transaction --file=drizzle/migrations/0054_allow_named_cash_excess.sql
db --single-transaction --file=drizzle/migrations/0055_allow_electronic_and_split_excess.sql
db --file=tests/sql/sales-electronic-excess.sql
db --file=tests/sql/sales-integrity.sql
db --single-transaction --file=drizzle/migrations/0057_update_price_floor_to_special_price.sql
db --single-transaction --file=drizzle/migrations/0057_update_price_floor_to_special_price.sql
db --file=tests/sql/sales-special-price-floor.sql
# Race two separate sessions for the last dozen. Both commands must finish.
race_return() {
  db <<'SQL'
BEGIN;
SELECT set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
SET LOCAL ROLE authenticated;
SELECT public.post_return(gen_random_uuid(),invoice_id,NULL,'Walk-in','10000000-0000-4000-8000-000000000002',
  'YER',1,'cash','نقدي','race',jsonb_build_array(jsonb_build_object(
    'product_id',product_id,'quantity',1,'unit_price_yer',1200,'original_line_id',id)))
FROM public.sales_items WHERE conversion_factor=12;
SELECT pg_sleep(0.2);
COMMIT;
SQL
}
race_return >"$scratch/one" 2>&1 &
one=$!
race_return >"$scratch/two" 2>&1 &
two=$!
successes=0
if wait "$one"; then successes=$((successes+1)); fi
if wait "$two"; then successes=$((successes+1)); fi
if ((successes!=1)) || ! grep -q 'كمية المرتجع تتجاوز' "$scratch/one" "$scratch/two"; then
  cat "$scratch/one" "$scratch/two" >&2
  exit 1
fi
db -c "DO \$\$ BEGIN IF (SELECT sum(quantity) FROM public.stock) IS DISTINCT FROM 24 THEN RAISE EXCEPTION 'race balance'; END IF; END \$\$;"
printf 'Cash shift, sale replay, return, stock, cash, and journal reconciliation passed.\n'

# Supabase and Drizzle carry the same service release; do not let their SQL drift.
cmp supabase/migrations/20261219160000_service_orders.sql drizzle/migrations/20261219160000_service_orders.sql
db --file=drizzle/migrations/20261219160000_service_orders.sql
db --file=tests/sql/service-orders.sql

# Notification templates must be writable through their scoped RPC on both migration paths.
notification_migration=20261221220000_customer_notification_settings.sql
cmp "supabase/migrations/$notification_migration" "drizzle/migrations/$notification_migration"
db --single-transaction --file="drizzle/migrations/$notification_migration"
db --single-transaction --file="drizzle/migrations/$notification_migration"
db --file=tests/sql/customer-notification-settings.sql

for migration in 20261221231000_notification_preferences.sql 20261221232000_loyalty_program.sql 20261221233000_trial_balance_posted_only.sql 20261221235500_atomic_sales_documents.sql 20261221235600_purchase_order_draft_client_id.sql; do
  cmp "supabase/migrations/$migration" "drizzle/migrations/$migration"
  db --single-transaction --file="drizzle/migrations/$migration"
  db --single-transaction --file="drizzle/migrations/$migration"
done
db --file=tests/sql/erp-operations-preferences.sql
db --file=tests/sql/trial-balance-posted.sql
db --file=tests/sql/companion-sales-documents.sql
db --file=tests/sql/purchase-order-draft.sql

if [[ "${ERP_RUN_RECOVERY_DRILL:-0}" == 1 ]]; then
  # Trust only the archive generated here from this disposable test cluster.
  env -i PATH="$PATH" "$pg_bin/pg_dump" --host="$scratch" --username=shift_smoke --dbname=postgres \
    --no-owner --no-privileges --format=custom --file="$scratch/recovery.dump"
  db --command='CREATE DATABASE erp_recovery_drill'
  env -i PATH="$PATH" "$pg_bin/pg_restore" --exit-on-error --host="$scratch" --username=shift_smoke \
    --dbname=erp_recovery_drill --no-owner --no-privileges "$scratch/recovery.dump"
  reconciliation="SELECT (SELECT count(*) FROM public.products),
    (SELECT coalesce(sum(quantity),0) FROM public.stock),
    (SELECT count(*) FROM public.sales_invoices),
    (SELECT count(*) FROM public.sales_returns),
    (SELECT coalesce(sum(amount * rate_to_yer),0) FROM public.cash_transactions),
    (SELECT count(*) FROM public.journal_entries),
    (SELECT coalesce(sum(total_debit_base - total_credit_base),0) FROM public.journal_entries)"
  if [[ "$(db --tuples-only --no-align --command="$reconciliation")" != \
    "$(db --dbname=erp_recovery_drill --tuples-only --no-align --command="$reconciliation")" ]]; then
    printf 'Recovered ERP totals differ from the source\n' >&2
    exit 1
  fi
  printf 'Full local recovery restored schema and reconciled ERP totals.\n'
fi
