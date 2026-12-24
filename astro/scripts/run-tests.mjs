import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const astroRoot = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const cacheRoot = path.join(astroRoot, '.astro');
mkdirSync(cacheRoot, { recursive: true });
const tempDir = mkdtempSync(path.join(cacheRoot, 'test-run-'));
const outfile = path.join(tempDir, 'garden.test.mjs');

try {
  await build({
    entryPoints: [path.join(astroRoot, 'tests', 'garden.test.ts')],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    packages: 'external',
  });

  const result = spawnSync(process.execPath, ['--test', outfile], {
    stdio: 'inherit',
  });
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}
