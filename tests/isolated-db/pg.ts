// Runs SQL against the LOCAL ISOLATED database only (unix socket /tmp/pgiso, port 55432).
// The environment is cleared so the shared backend's PG* variables can never be used.
export const ISO = { host: '/tmp/pgiso', port: '55432', db: 'calsan_iso' };

export type Role = 'anon' | 'authenticated' | 'service_role' | 'postgres';

export function psql(sql: string, opts: { role?: Role; sub?: string | null; db?: string } = {}) {
  const role = opts.role ?? 'postgres';
  sql = sql.trim().endsWith(';') ? sql : sql + ';';
  const claims = opts.sub ? JSON.stringify({ sub: opts.sub, role }) : '';
  const wrapped = role === 'postgres' ? sql : `BEGIN;
SET LOCAL "request.jwt.claims" TO '${claims}';
SET LOCAL ROLE ${role};
${sql}
COMMIT;`;
  const p = Bun.spawnSync(['psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1',
    '-h', ISO.host, '-p', ISO.port, '-U', 'postgres', '-d', opts.db ?? ISO.db, '-c', wrapped],
    { env: { PATH: process.env.PATH ?? '/bin' } });
  const out = p.stdout.toString().trim().split('\n').filter((l) => l && l !== 'BEGIN' && l !== 'COMMIT' && l !== 'SET');
  return { ok: p.exitCode === 0, out: out.filter((l) => !/^\s*$/.test(l)), err: p.stderr.toString() };
}

export function isoAvailable(): boolean {
  return psql('select 1', { db: 'postgres' }).ok;
}

export function resetIsolatedDb(files: string[]): void {
  const admin = (sql: string) => {
    const r = psql(sql, { db: 'postgres' });
    if (!r.ok) throw new Error(r.err);
  };
  admin(`DROP DATABASE IF EXISTS ${ISO.db} WITH (FORCE)`);
  admin(`CREATE DATABASE ${ISO.db}`);
  for (const f of files) {
    const p = Bun.spawnSync(['psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-h', ISO.host, '-p', ISO.port,
      '-U', 'postgres', '-d', ISO.db, '-f', f], { env: { PATH: process.env.PATH ?? '/bin' } });
    if (p.exitCode !== 0) throw new Error(`${f}: ${p.stderr.toString()}`);
  }
}
