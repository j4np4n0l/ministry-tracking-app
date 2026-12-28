import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { readdirSync } from 'node:fs';

const mode = process.argv[2] ?? 'init';
const envPath = '.env.local';

if (mode === 'init') {
  if (existsSync(envPath)) {
    console.log('.env.local already exists. It was left unchanged.');
  } else {
    const template = readFileSync('.env.example', 'utf8');
    writeFileSync(envPath, template.replace('YOUR_64_HEX_CHARACTER_KEY', randomBytes(32).toString('hex')), { flag: 'wx', mode: 0o600 });
    console.log('Created .env.local with a unique PIN encryption key.');
  }
  console.log('Enter your Supabase URL and keys in .env.local, then run npm run setup:check.');
} else if (mode === 'check') {
  if (!existsSync(envPath)) throw new Error('Run npm run setup first.');
  const env = Object.fromEntries(readFileSync(envPath, 'utf8').split(/\r?\n/)
    .filter(line => /^[A-Z_]+=/.test(line)).map(line => {
      const index = line.indexOf('=');
      return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(['"])(.*)\1$/, '$2')];
    }));
  const missing = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']
    .filter(key => !env[key] || /YOUR_|\\/.test(env[key]));
  if (env.NEXT_PUBLIC_SUPABASE_URL && !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(env.NEXT_PUBLIC_SUPABASE_URL)) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!/^[a-f0-9]{64}$/i.test(env.PUBLISHER_PIN_ENCRYPTION_KEY ?? '')) missing.push('PUBLISHER_PIN_ENCRYPTION_KEY');
  if (missing.length) { console.error('Check these settings:', [...new Set(missing)].join(', ')); process.exitCode = 1; }
  else console.log('Local settings have the expected format. Connection and permissions have not been tested.');
} else if (mode === 'sql') {
  const folder = join('supabase', 'migrations');
  const migrations = readdirSync(folder).filter(name => /^\d+.*\.sql$/.test(name)).sort();
  const parts = [readFileSync('supabase/000_initial_schema.sql', 'utf8'), '\nset search_path = public, extensions, pg_catalog;\n', ...migrations.map(name => `\n-- ${name}\n${readFileSync(join(folder, name), 'utf8')}`)];
  const output = 'supabase/fresh-install.generated.sql';
  writeFileSync(output, '-- NEW EMPTY SUPABASE PROJECTS ONLY. Review and run in SQL Editor.\n' + parts.join('\n'), { flag: 'wx' });
  console.log(`Created ${output}. Delete this generated file before regenerating.`);
} else {
  throw new Error('Unknown setup mode.');
}
