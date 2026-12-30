#!/usr/bin/env node
// Does core run by itself? Puts nothing but core/ and one script into an empty folder, far from any node_modules, and
// lets the script draw, compare and apply a design there (scripts/core/alone-run.mjs).
//   npm run core:alone
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'distudio-alone-'));
try {
  cpSync(join(root, 'core'), join(dir, 'core'), { recursive: true });
  cpSync(join(root, 'scripts/core/alone-run.mjs'), join(dir, 'run.mjs'));
  const node = (...a) => spawnSync(process.execPath, a, { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } });
  // Every file loads by itself, not only those the script needs.
  const files = readdirSync(join(dir, 'core'), { recursive: true }).filter((f) => f.endsWith('.mjs')), all = node('--input-type=module', '-e', files.map((f) => `await import(${JSON.stringify(pathToFileURL(join(dir, 'core', f)).href)});`).join('\n'));
  if (all.status) { console.error(all.stderr); process.exitCode = 1; } else {
    const run = node('run.mjs');
    process.stdout.write(run.stdout); process.stderr.write(run.stderr);
    console.log(run.status ? 'core does not run alone' : `core runs alone (${files.length} files)`); process.exitCode = run.status ? 1 : 0;
  }
} finally { rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); }
