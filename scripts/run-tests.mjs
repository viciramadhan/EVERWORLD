import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const testsDir = path.resolve(process.cwd(), 'tests');
const testFiles = fs
  .readdirSync(testsDir)
  .filter((name) => name.endsWith('.test.ts'))
  .sort()
  .map((name) => path.join(testsDir, name));

if (testFiles.length === 0) {
  console.error('No *.test.ts files found in tests/');
  process.exit(1);
}

const cacheBaseDir = path.resolve(process.cwd(), 'node_modules');
fs.mkdirSync(cacheBaseDir, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheBaseDir, '.tmp-everworld-tests-'));

try {
  const builtFiles = [];
  for (const entry of testFiles) {
    const outName = path.basename(entry, '.ts') + '.mjs';
    const outfile = path.join(tmpDir, outName);
    await esbuild.build({
      entryPoints: [entry],
      outfile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node22',
      sourcemap: 'inline',
      packages: 'external',
    });
    builtFiles.push(outfile);
  }

  const run = spawnSync(process.execPath, ['--test', ...builtFiles], {
    stdio: 'inherit',
  });
  process.exit(run.status ?? 1);
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
