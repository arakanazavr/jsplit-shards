import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { USAGE, UsageError, parseArgs } from "./args.ts";
import { imbalance, recordBytes, shardName, splitRecords } from "./split.ts";

export interface Sink {
  write(chunk: string): unknown;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const units = ["KiB", "MiB", "GiB", "TiB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit]}`;
}

export function formatPlan(names: string[], totals: number[]): string {
  const width = Math.max(5, ...names.map((name) => name.length));
  const rows = names.map((name, index) => `${name.padEnd(width)}  ${formatBytes(totals[index]).padStart(9)}`);
  const sum = totals.reduce((acc, value) => acc + value, 0);
  rows.push(`${"total".padEnd(width)}  ${formatBytes(sum).padStart(9)}`);
  rows.push(`imbalance: ${imbalance(totals).toFixed(1)}%`);
  return rows.join("\n");
}

export function readRecords(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0);
}

export function run(argv: string[], out: Sink = process.stdout, err: Sink = process.stderr): number {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs(argv);
  } catch (error) {
    if (error instanceof UsageError) {
      err.write(`jsplit: ${error.message}\n`);
      return 2;
    }
    throw error;
  }
  if (parsed.kind === "help") {
    out.write(`${USAGE}\n`);
    return 0;
  }
  const { input, shards, outDir, prefix, dryRun } = parsed.options;
  const records = readRecords(input);
  if (records.length === 0) {
    err.write(`jsplit: ${input} holds no records\n`);
    return 1;
  }
  const buckets = splitRecords(records, shards);
  const totals = buckets.map((bucket) => bucket.reduce((acc, line) => acc + recordBytes(line), 0));
  const names = buckets.map((_, index) => shardName(prefix, index, shards));
  if (!dryRun) {
    mkdirSync(outDir, { recursive: true });
    buckets.forEach((bucket, index) => {
      const body = bucket.length === 0 ? "" : `${bucket.join("\n")}\n`;
      writeFileSync(join(outDir, names[index]), body, "utf8");
    });
  }
  out.write(`${formatPlan(names, totals)}\n`);
  return 0;
}

const invoked = process.argv[1];
if (invoked !== undefined && import.meta.url === pathToFileURL(invoked).href) {
  process.exitCode = run(process.argv.slice(2));
}
