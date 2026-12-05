/** Byte accounting and record distribution for JSONL sharding. */

export interface ShardPlan {
  assignment: number[];
  totals: number[];
}

export function recordBytes(line: string): number {
  return Buffer.byteLength(line, "utf8") + 1;
}

export function planShards(sizes: number[], shards: number): ShardPlan {
  if (!Number.isInteger(shards) || shards < 1) {
    throw new RangeError(`shard count must be a positive integer, got ${shards}`);
  }
  const totals = new Array<number>(shards).fill(0);
  const assignment: number[] = [];
  const total = sizes.reduce((acc, size) => acc + size, 0);
  const width = total / shards;
  let cursor = 0;
  for (const size of sizes) {
    const midpoint = cursor + size / 2;
    const raw = width > 0 ? Math.floor(midpoint / width) : 0;
    const shard = Math.min(shards - 1, Math.max(0, raw));
    assignment.push(shard);
    totals[shard] += size;
    cursor += size;
  }
  return { assignment, totals };
}

export function splitRecords(lines: string[], shards: number): string[][] {
  const plan = planShards(lines.map(recordBytes), shards);
  const buckets: string[][] = Array.from({ length: shards }, () => []);
  lines.forEach((line, index) => {
    buckets[plan.assignment[index]].push(line);
  });
  return buckets;
}

export function shardName(prefix: string, index: number, count: number): string {
  const width = Math.max(3, String(Math.max(count - 1, 0)).length);
  const stamp = String(index).padStart(width, "0");
  const limit = String(count).padStart(width, "0");
  return `${prefix}-${stamp}-of-${limit}.jsonl`;
}

export function imbalance(totals: number[]): number {
  const sum = totals.reduce((acc, value) => acc + value, 0);
  if (sum === 0 || totals.length === 0) {
    return 0;
  }
  const ideal = sum / totals.length;
  const worst = Math.max(...totals.map((value) => Math.abs(value - ideal)));
  return (worst / ideal) * 100;
}
