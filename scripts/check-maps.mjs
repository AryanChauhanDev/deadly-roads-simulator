/**
 * Automatic map checks (src/world/validation). Reports defects, changes nothing.
 *
 *   node scripts/check-maps.mjs                 every map, every finding
 *   node scripts/check-maps.mjs --summary       totals and one line per map and check
 *   node scripts/check-maps.mjs --map sach-pass one map (repeat for more; no similarity for one)
 *   node scripts/check-maps.mjs --json          the report as JSON
 *
 * Exit code 1 when any error is reported, 2 for a bad argument.
 */
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const args = process.argv.slice(2);
const wanted = args.flatMap((arg, i) => (arg === '--map' ? [args[i + 1]] : []));

// Vite loads the TypeScript and JSON the way the game does; no server is started.
const load = async (path) =>
  (await runnerImport(fileURLToPath(new URL(path, import.meta.url)), { configFile: false, logLevel: 'error' })).module;
const { runMapChecks, formatMapReport } = await load('../src/world/validation/index.ts');
const { EXTREME_MAPS_100 } = await load('../src/world/LevelCatalog.ts');

const unknown = wanted.filter((id) => !EXTREME_MAPS_100.some((m) => m.id === id));
if (unknown.length) {
  console.error(`Unknown map id: ${unknown.join(', ')}`);
  process.exit(2);
}

const started = Date.now();
const report = runMapChecks(wanted.length ? EXTREME_MAPS_100.filter((m) => wanted.includes(m.id)) : EXTREME_MAPS_100);
if (args.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(formatMapReport(report, !args.includes('--summary')));
  console.log(`\nChecked in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
}
process.exitCode = report.totals.errors > 0 ? 1 : 0;
