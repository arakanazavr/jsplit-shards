import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UsageError, parseArgs } from "../src/args.ts";
import { imbalance, planShards, shardName, splitRecords } from "../src/split.ts";
import { formatBytes, formatPlan, run } from "../src/cli.ts";

const SAMPLE = [
  '{"event":"start","run":1}',
  '{"event":"step","run":1,"step":1}',
  '{"event":"step","run":1,"step":2}',
  '{"event":"end","run":1}',
];

interface Capture {
  sink: { write: (chunk: string) => void };
  text: () => string;
}

function capture(): Capture {
  const chunks: string[] = [];
  return {
    sink: {
      write: (chunk: string) => {
        chunks.push(chunk);
      },
    },
    text: () => chunks.join(""),
  };
}

function sampleFile(): { dir: string; path: string } {
  const dir = mkdtempSync(join(tmpdir(), "jsplit-"));
  const path = join(dir, "events.jsonl");
  writeFileSync(path, `${SAMPLE.join("\n")}\n`, "utf8");
  return { dir, path };
}

test("parseArgs fills defaults", () => {
  const parsed = parseArgs(["events.jsonl"]);
  assert.equal(parsed.kind, "run");
  if (parsed.kind !== "run") return;
  assert.equal(parsed.options.shards, 4);
  assert.equal(parsed.options.outDir, "parts");
  assert.equal(parsed.options.prefix, "part");
  assert.equal(parsed.options.dryRun, false);
});

test("parseArgs accepts spaced and inline values", () => {
  const spaced = parseArgs(["events.jsonl", "--shards", "3", "--out", "out", "--prefix", "chunk"]);
  const inline = parseArgs(["--shards=7", "--dry-run", "events.jsonl"]);
  assert.equal(spaced.kind, "run");
  assert.equal(inline.kind, "run");
  if (spaced.kind !== "run" || inline.kind !== "run") return;
  assert.equal(spaced.options.shards, 3);
  assert.equal(spaced.options.outDir, "out");
  assert.equal(spaced.options.prefix, "chunk");
  assert.equal(inline.options.shards, 7);
  assert.equal(inline.options.dryRun, true);
});

test("parseArgs rejects bad input", () => {
  assert.throws(() => parseArgs([]), UsageError);
  assert.throws(() => parseArgs(["events.jsonl", "--shards", "0"]), UsageError);
  assert.throws(() => parseArgs(["events.jsonl", "--shards", "two"]), UsageError);
  assert.throws(() => parseArgs(["events.jsonl", "--nope"]), UsageError);
  assert.throws(() => parseArgs(["a.jsonl", "b.jsonl"]), UsageError);
});

test("planShards balances equal records", () => {
  const plan = planShards([10, 10, 10, 10], 2);
  assert.deepEqual(plan.assignment, [0, 0, 1, 1]);
  assert.deepEqual(plan.totals, [20, 20]);
});

test("planShards keeps an oversized record intact", () => {
  const plan = planShards([5, 500, 5], 2);
  assert.deepEqual(plan.assignment, [0, 1, 1]);
  assert.equal(plan.totals[1] >= 500, true);
});

test("splitRecords preserves source order", () => {
  const buckets = splitRecords(SAMPLE, 2);
  assert.equal(buckets.length, 2);
  assert.deepEqual([...buckets[0], ...buckets[1]], SAMPLE);
});

test("shardName pads the index", () => {
  assert.equal(shardName("part", 2, 4), "part-002-of-004.jsonl");
  assert.equal(shardName("chunk", 11, 1200), "chunk-0011-of-1200.jsonl");
});

test("imbalance reports the worst deviation", () => {
  assert.equal(imbalance([10, 10]), 0);
  assert.equal(imbalance([0, 0]), 0);
  assert.equal(Math.round(imbalance([10, 30])), 50);
});

test("formatBytes scales units", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2.0 KiB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MiB");
});

test("formatPlan ends with totals", () => {
  const text = formatPlan(["part-000-of-002.jsonl", "part-001-of-002.jsonl"], [10, 10]);
  assert.match(text, /total/);
  assert.match(text, /imbalance: 0.0%/);
});

test("run writes shards to disk", () => {
  const { dir, path } = sampleFile();
  const out = join(dir, "parts");
  const { sink, text } = capture();
  assert.equal(run([path, "--shards", "2", "--out", out], sink, sink), 0);
  const names = readdirSync(out).sort();
  assert.equal(names.length, 2);
  const merged = names.map((name) => readFileSync(join(out, name), "utf8")).join("");
  assert.equal(merged.trim().split("\n").length, SAMPLE.length);
  assert.match(text(), /total/);
});

test("run dry run leaves the directory alone", () => {
  const { dir, path } = sampleFile();
  const out = join(dir, "parts");
  const { sink } = capture();
  assert.equal(run([path, "--shards", "2", "--out", out, "--dry-run"], sink, sink), 0);
  assert.throws(() => readdirSync(out));
});

test("run rejects empty input", () => {
  const dir = mkdtempSync(join(tmpdir(), "jsplit-empty-"));
  const path = join(dir, "empty.jsonl");
  writeFileSync(path, "\n\n", "utf8");
  const { sink, text } = capture();
  assert.equal(run([path], sink, sink), 1);
  assert.match(text(), /holds no records/);
});

test("run reports usage errors", () => {
  const { sink, text } = capture();
  assert.equal(run(["--shards", "0"], sink, sink), 2);
  assert.match(text(), /jsplit:/);
});
