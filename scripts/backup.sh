#!/usr/bin/env bash
set -euo pipefail
umask 077
missing=()
for name in BACKUP_DATABASE_URL BACKUP_PASSPHRASE SUPABASE_S3_ENDPOINT AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_REGION; do
  if [[ -z "${!name:-}" ]]; then
    missing+=("$name")
  fi
done
if (( ${#missing[@]} > 0 )); then
  printf 'Backup configuration is missing these environment variables: %s\n' "${missing[*]}" >&2
  printf 'See docs/backup-setup.md for the corresponding GitHub Actions secrets.\n' >&2
  exit 1
fi
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
export GNUPGHOME="$work/gpg"
mkdir -m 700 "$GNUPGHOME" "$work/data" "$work/check"
PGSSLMODE=require pg_dump --dbname="$BACKUP_DATABASE_URL" -Fc -f "$work/data/database.dump"
unset BACKUP_DATABASE_URL
# Use Supabase Storage's S3 endpoint exclusively. Store object keys in a manifest,
# never as local paths (keys can contain slashes and relative segments).
python3 scripts/backup-storage.py "$work/data"
unset AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY
(cd "$work/data" && find . -type f ! -name SHA256SUMS -print0 | xargs -0 sha256sum > SHA256SUMS)
archive="$PWD/erp-backup.tar.gpg"
tar -C "$work/data" -cf - . | gpg --batch --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --output "$archive" 3<<<"$BACKUP_PASSPHRASE"
gpg --batch --pinentry-mode loopback --passphrase-fd 3 --decrypt "$archive" 3<<<"$BACKUP_PASSPHRASE" | tar -xf - -C "$work/check"
unset BACKUP_PASSPHRASE
(cd "$work/check" && sha256sum --quiet -c SHA256SUMS)
env -i PATH="$PATH" HOME="$HOME" USER="$(id -un)" pg_virtualenv python3 scripts/verify-backup.py "$work/check/database.dump" >"$work/verify.log" 2>&1 || { echo "Isolated data restore failed"; exit 1; }
grep "Restored data" "$work/verify.log"
