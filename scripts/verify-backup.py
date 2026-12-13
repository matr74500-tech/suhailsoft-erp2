"""Replay public table data into disposable text tables, without executing dump SQL."""
import re
import subprocess
import sys

required = {'products', 'stock', 'sales_invoices', 'sales_returns', 'journal_entries'}
seen = set()
with subprocess.Popen(['pg_restore', '--data-only', '--schema=public', '-f', '-', sys.argv[1]], stdout=subprocess.PIPE) as dump, subprocess.Popen(['psql', '-Xq', '-v', 'ON_ERROR_STOP=1'], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL) as db:
    for line in dump.stdout:
        if not line.startswith(b'COPY '):
            continue
        match = re.fullmatch(rb'COPY public\.([a-z_0-9]+) \(([a-z_0-9", ]+)\) FROM stdin;\n', line)
        if not match:
            raise RuntimeError('Unexpected table format')
        table, columns = match.groups()
        seen.add(table.decode())
        fields = b', '.join(b'c%d text' % i for i in range(len(columns.split(b','))))
        db.stdin.write(b'CREATE TEMP TABLE check_' + table + b' (' + fields + b');\nCOPY check_' + table + b' FROM stdin;\n')
        for row in dump.stdout:
            db.stdin.write(row)
            if row == b'\\.\n':
                break
        else:
            raise RuntimeError('Truncated COPY')
    db.stdin.close()
    if dump.wait() or db.wait() or not required <= seen:
        raise RuntimeError('Incomplete database backup')
print('Restored data for', len(seen), 'public tables in an isolated PostgreSQL instance')
