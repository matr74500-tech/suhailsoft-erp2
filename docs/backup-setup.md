<!-- coderabbit-ai-generated:v1 -->

# Set up encrypted ERP backups

Add the following repository secrets in [GitHub Actions settings](https://github.com/matr74500-tech/suhailsoft-erp2/settings/secrets/actions) using an account that can manage repository secrets. Use the values for the same Supabase project that serves the production ERP.

| GitHub Actions secret           | Script environment variable | Value                                                                                                                    |
| ------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `BACKUP_DATABASE_URL`           | `BACKUP_DATABASE_URL`       | PostgreSQL connection string for a backup role that can dump the database. The runner must be able to reach it over TLS. |
| `BACKUP_PASSPHRASE`             | `BACKUP_PASSPHRASE`         | A dedicated archive passphrase. Keep a secure copy for restore.                                                          |
| `SUPABASE_S3_ENDPOINT`          | `SUPABASE_S3_ENDPOINT`      | The project's Storage S3 endpoint.                                                                                       |
| `SUPABASE_S3_REGION`            | `AWS_REGION`                | The region for that endpoint.                                                                                            |
| `SUPABASE_S3_ACCESS_KEY_ID`     | `AWS_ACCESS_KEY_ID`         | Storage S3 access key ID with access to list and read the buckets and objects being backed up.                           |
| `SUPABASE_S3_SECRET_ACCESS_KEY` | `AWS_SECRET_ACCESS_KEY`     | Secret key paired with that access key ID.                                                                               |

After saving the secrets, open [Encrypted ERP backup](https://github.com/matr74500-tech/suhailsoft-erp2/actions/workflows/erp-backup.yml) and run it on `main`. Verify that the backup step reports restored public table data and that the run uploads an encrypted `erp-backup-*` artifact. The verification replays table data in a disposable database; it does not replace a full recovery drill. GitHub Actions retains the artifact for 30 days.
