# jsplit-shards

Partition a JSONL corpus into byte-balanced shards without breaking records.

```
node --experimental-strip-types src/cli.ts events.jsonl --shards 4 --out parts/
```
