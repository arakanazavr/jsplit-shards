# jsplit-shards

`jsplit` partitions a JSONL corpus into a fixed number of byte-balanced shards without splitting a record across files. The motivating workload is evaluation logging: a run directory often holds one multi-gigabyte `events.jsonl`, while the downstream harness wants several similarly sized files it can read in parallel.

## Quick start

```
node --experimental-strip-types src/cli.ts eval/events.jsonl --shards 4 --out parts/
```

The command above writes the shard files and prints the resulting plan:

```
part-000-of-004.jsonl      1.1 MiB
part-001-of-004.jsonl      1.1 MiB
part-002-of-004.jsonl      1.0 MiB
part-003-of-004.jsonl      1.0 MiB
total                      4.2 MiB
imbalance: 4.8%
```

## How it works

Each record is measured with `Buffer.byteLength` plus one byte for the newline. A record joins shard `floor((offset + size / 2) / (total / shards))`, clamped to the last shard, where `offset` is the byte position of the record in the source. Using the byte midpoint instead of the record count keeps shards close to even when a handful of records are far longer than the rest. Source order is preserved inside every shard, so each output file is valid JSONL on its own.

The `imbalance` line reports the worst absolute deviation from the ideal shard size as a percentage of that ideal. A value near zero means the split is close to uniform.

## Options

| Flag | Default | Meaning |
| --- | --- | --- |
| `--shards <n>` | `4` | Output file count, integer in 1..512 |
| `--out <dir>` | `parts` | Destination directory, created when missing |
| `--prefix <name>` | `part` | File name prefix, `[A-Za-z0-9._-]` only |
| `--dry-run` | off | Print the plan without writing anything |

Flags accept both `--shards 4` and `--shards=4`. Exit codes: `0` success, `1` input without records, `2` usage error.

## Output naming

Names are zero padded to at least three digits and carry the total shard count, for example `part-002-of-004.jsonl`. Padding widens automatically above 999 shards, so lexical order keeps matching numeric order.

## Project layout

```
src/args.ts    flag parsing and usage text
src/split.ts   byte accounting and record distribution
src/cli.ts     filesystem writes and the plan table
tests/         node:test suites
```

## Development

```
node --experimental-strip-types --test tests/
node --experimental-strip-types --check src/cli.ts
```

Only node built-ins are used, and the sources stay inside erasable TypeScript syntax so `--experimental-strip-types` runs them directly.

## Limitations

The whole input is read into memory, which suits corpora up to a few gigabytes. Shard boundaries are approximate by construction and a single oversized record cannot be divided. Blank lines are dropped, and the output is not byte-identical to the input.
