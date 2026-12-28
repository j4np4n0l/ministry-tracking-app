import { readFileSync, writeFileSync } from 'node:fs';
import { createDecipheriv, pbkdf2Sync } from 'node:crypto';

const input = process.argv[2];
if (!input || !process.stdin.isTTY) {
  console.error('Usage: node backup-decrypt.mjs <file.mtrbackup> (in an interactive terminal)');
  process.exit(1);
}
const bytes = readFileSync(input);
if (bytes.length < 52 || bytes.subarray(0, 8).toString() !== 'MTRBK001') throw new Error('Invalid backup format.');
process.stdout.write('Backup passphrase: ');
process.stdin.setRawMode(true);
process.stdin.resume();
process.stdin.setEncoding('utf8');
let password = '';
process.stdin.on('data', chunk => {
  for (const char of chunk) {
    if (char === '\u0003') process.exit(1);
    if (char === '\r' || char === '\n') {
      process.stdin.setRawMode(false); process.stdin.pause(); process.stdout.write('\n');
      try {
        const key = pbkdf2Sync(password, bytes.subarray(8, 24), 310000, 32, 'sha256');
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(24, 36));
        decipher.setAuthTag(bytes.subarray(-16));
        const zip = Buffer.concat([decipher.update(bytes.subarray(36, -16)), decipher.final()]);
        writeFileSync(input + '.zip', zip, { flag: 'wx', mode: 0o600 });
        console.log('Recovered ' + input + '.zip');
      } catch {
        console.error('Could not decrypt backup or output already exists.'); process.exitCode = 1;
      }
      return;
    }
    if (char === '\u007f' || char === '\b') password = password.slice(0, -1);
    else password += char;
  }
});
