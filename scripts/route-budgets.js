#!/usr/bin/env node
/**
 * Per-route JS budgets (#1163). Reads .next/app-build-manifest.json (webpack
 * build) plus the shared rootMainFiles, sums each route's JS, compares with
 * route-budgets.json and prints a markdown table (also appended to
 * $GITHUB_STEP_SUMMARY). Exits 1 if any route is over budget.
 * Optional: ROUTE_BUDGET_BASELINE=<json of {route: bytes}> adds a delta column.
 */
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const nextDir = path.join(root, '.next');
const config = JSON.parse(fs.readFileSync(path.join(root, 'route-budgets.json'), 'utf8'));

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

const manifest = readJson(path.join(nextDir, 'app-build-manifest.json'));
if (!manifest || !manifest.pages) {
  console.error('app-build-manifest.json not found. Run `npm run build` first.');
  process.exit(1);
}
const baseline = process.env.ROUTE_BUDGET_BASELINE ? readJson(process.env.ROUTE_BUDGET_BASELINE) || {} : {};
const sizeCache = new Map();
function size(file) {
  if (!sizeCache.has(file)) {
    let s = 0;
    try { s = fs.statSync(path.join(nextDir, file)).size; } catch {}
    sizeCache.set(file, s);
  }
  return sizeCache.get(file);
}

const kb = (b) => (b / 1024).toFixed(1);
const rows = [];
let failed = false;
for (const [page, files] of Object.entries(manifest.pages)) {
  const route = page.replace(/\/page$/, '') || '/';
  if (route.startsWith('/api') || route.includes('/_') ) continue;
  const total = [...new Set(files)].filter((f) => f.endsWith('.js')).reduce((n, f) => n + size(f), 0);
  const budget = (config.routes[route] ?? config.default) * 1024;
  const over = total > budget;
  failed = failed || over;
  const delta = baseline[route] != null ? `${total - baseline[route] >= 0 ? '+' : ''}${kb(total - baseline[route])} KB` : 'n/a';
  rows.push({ route, total, line: `| \`${route}\` | ${kb(total)} KB | ${kb(budget)} KB | ${delta} | ${over ? 'OVER' : 'ok'} |` });
}
rows.sort((a, b) => b.total - a.total);
const out = ['## Per-route JS budgets', '', '| Route | JS | Budget | Delta | Status |', '| --- | --- | --- | --- | --- |', ...rows.map((r) => r.line)].join('\n');
console.log(out);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, out + '\n');
if (failed) {
  console.error('\nOne or more routes exceed their budget in route-budgets.json.');
  process.exit(1);
}
