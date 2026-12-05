import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { checkLedger } from '../core/integrity';
import { loadConfig } from '../config';

/** Read-only ledger check: `pnpm check` (uses FLATMATE_DATA_DIR) or pass a database file path. */
const path = process.argv[2] ?? join(loadConfig().FLATMATE_DATA_DIR, 'flatmate.sqlite');
const db = new DatabaseSync(path, { readOnly: true });
const problems = checkLedger(db);
db.close();
if (problems.length) {
  console.error(`✗ ${problems.length} problem(s) in ${path}`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`✓ Ledger consistent: ${path}`);
