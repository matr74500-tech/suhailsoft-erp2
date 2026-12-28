# Archived incompatible `supabase/migrations/` files

These 3 SQL files were moved out of `supabase/migrations/` so Supabase Branching / Preview Databases and `supabase db push` do not fail on them:

- `20261217155220_post_return_conversion_factor.sql` — explicitly warns against standalone execution and produces invalid SQL.
- `20261217164704_journal_unit_cost_triggers.sql` — contains escaped `\$\$` delimiters, `STABLE` volatility on write triggers, and a conflicting `journal_unit_cost` signature.
- `20261218150000_post_return_sale_conversion_factor.sql` — contains multiple syntax errors (`$$_;`, stray `END IF;`, undefined `prosrc`).

## Note for Supabase Preview Branches

The remaining 7 files in `supabase/migrations/` (`20261219160000`–`20261221235600`) are incremental migrations that depend on the base schema managed in `drizzle/migrations/` (and live project `lewfrrzbhwhpsuuhtdow`).

To make **Supabase Automatic Branching / Preview Databases** succeed from an empty database, export the live `public` schema baseline once from your local machine or CI and commit it as the first migration in `supabase/migrations/`:

```bash
supabase link --project-ref lewfrrzbhwhpsuuhtdow
supabase db dump --schema public -f supabase/migrations/00000000000000_baseline.sql
```

Alternatively, disable Automatic Branching in the Supabase Dashboard if migrations continue to be managed via `drizzle/migrations/`.
