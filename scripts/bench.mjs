#!/usr/bin/env node
/**
 * Traversal benchmark for recursive-readdir-async (refs #57).
 *
 * Measures list(path, { recursive: true }) over a target directory (default:
 * ./node_modules) and reports wall-clock time and item count per run.
 *
 * Usage: node scripts/bench.mjs [targetDir] [runs]
 *
 * Note: the first run is reported as 'warmup' (filesystem cache aside, it
 * exercises module init and JIT). Compare runs across builds of the same
 * machine/storage to evaluate traversal changes.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as rra from '../lib/esm/index.js';

const target = process.argv[2] || 'node_modules';
const runs = Number(process.argv[3] || 3);

// Reference count of entries actually present on disk (walked synchronously)
let onDisk = 0;
const walk = (dir) => {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    onDisk += 1;
    if (entry.isDirectory()) {
      walk(path.join(dir, entry.name));
    }
  }
};
walk(target);

console.log(`target: ${target} (${onDisk} entries on disk, runs: ${runs})`);

const total = runs + 1;
for (let i = 0; i < total; i++) {
  const start = process.hrtime.bigint();
  const result = await rra.list(target, { recursive: true });
  const ms = Number(process.hrtime.bigint() - start) / 1e6;
  const label = i === 0 ? 'warmup' : `run${i}`;
  const count = Array.isArray(result) ? result.length : `IError(${result?.error?.code ?? '?'})`;
  console.log(`${label}: ${ms.toFixed(1)} ms, items: ${count}`);
}
