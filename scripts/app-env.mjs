#!/usr/bin/env node

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

const [file, ...commandLine] = process.argv.slice(2);
let platform;
if (commandLine[0] === '--platform') {
  commandLine.shift();
  platform = commandLine.shift();
  if (!['web', 'ios', 'android'].includes(platform)) {
    console.error('Platform must be web, ios, or android.');
    process.exit(1);
  }
}
const [command, ...args] = commandLine;
if (!['.dev.vars', '.prod.vars'].includes(file) || !command) {
  console.error('Usage: node scripts/app-env.mjs .dev.vars|.prod.vars [--platform web|ios|android] command [args...]');
  process.exit(1);
}

const root = fileURLToPath(new URL('../', import.meta.url));
let contents;
try {
  contents = readFileSync(resolve(root, 'env', file), 'utf8');
} catch (error) {
  console.error(`Cannot read env/${file}: ${error.message}`);
  process.exit(1);
}
const vars = parseEnv(contents);
if (platform) {
  const overrideFile = `${file}.${platform}`;
  try {
    Object.assign(vars, parseEnv(readFileSync(resolve(root, 'env', overrideFile), 'utf8')));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`Cannot read env/${overrideFile}: ${error.message}`);
      process.exit(1);
    }
  }
}
const publicNames = [
  'EXPO_PUBLIC_API_URL',
];
const env = { ...process.env, EXPO_NO_DOTENV: '1' };
for (const name of publicNames) env[name] = vars[name] ?? '';
Object.assign(env, vars);

const result = spawnSync(command, args, {
  cwd: resolve(root, 'src'),
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exitCode = result.status ?? 1;
