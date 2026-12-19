#!/usr/bin/env node
/**
 * Generates the admin password hash (and a fresh session secret) for .env.
 *   npm run hash-password     prints the two lines to paste into .env
 *   npm run set-password      writes them into .env for you (other lines are kept)
 * The password is typed hidden and never stored in plain text.
 */
'use strict';
const crypto = require('crypto');
const readline = require('readline');
const { hashPassword } = require('../server/lib/auth');

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let muted = false;
    rl._writeToOutput = (s) => { if (!muted) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
    muted = true;
  });
}

async function main() {
  let password;
  if (!process.stdin.isTTY) {
    password = require('fs').readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  } else {
    password = await ask('New admin password (min 12 characters): ');
    const again = await ask('Repeat password: ');
    if (password !== again) { console.error('Passwords do not match.'); process.exit(1); }
  }
  if (password.length < 12) { console.error('Use at least 12 characters.'); process.exit(1); }
  const lines = { ADMIN_PASSWORD_HASH: hashPassword(password), SESSION_SECRET: crypto.randomBytes(48).toString('base64url') };
  if (process.argv.includes('--write')) {
    const fs = require('fs');
    const file = require('path').join(__dirname, '..', '.env');
    let env = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    for (const [k, v] of Object.entries(lines)) {
      const re = new RegExp(`^${k}=.*$`, 'm');
      env = re.test(env) ? env.replace(re, () => `${k}=${v}`) : env.replace(/\n?$/, '\n') + `${k}=${v}\n`;
    }
    fs.writeFileSync(file, env, { mode: 0o600 });
    console.log('✓ Saved ADMIN_PASSWORD_HASH and SESSION_SECRET in .env. Sign in at /admin/ with ADMIN_EMAIL and this password.');
    return;
  }
  console.log('\nPaste these lines into your .env file:\n');
  for (const [k, v] of Object.entries(lines)) console.log(`${k}=${v}`);
}

main();
