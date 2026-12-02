/** Command line surface for the JSONL shard splitter. */

export interface SplitOptions {
  input: string;
  shards: number;
  outDir: string;
  prefix: string;
  dryRun: boolean;
}

export type ParsedArgs = { kind: "help" } | { kind: "run"; options: SplitOptions };

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

export const USAGE = [
  "jsplit <input.jsonl> [options]",
  "",
  "  --shards <n>     number of output shards (default 4)",
  "  --out <dir>      destination directory (default parts)",
  "  --prefix <name>  output file name prefix (default part)",
  "  --dry-run        print the plan without writing shards",
  "  -h, --help       print this message",
].join("\n");

function takeValue(argv: string[], index: number, flag: string): string {
  const value = argv[index];
  if (value === undefined || value.startsWith("-")) {
    throw new UsageError(`${flag} expects a value`);
  }
  return value;
}

function splitFlag(arg: string): { flag: string; value: string | null } {
  const eq = arg.indexOf("=");
  if (eq === -1) {
    return { flag: arg, value: null };
  }
  return { flag: arg.slice(0, eq), value: arg.slice(eq + 1) };
}

export function parseArgs(argv: string[]): ParsedArgs {
  const options: SplitOptions = {
    input: "",
    shards: 4,
    outDir: "parts",
    prefix: "part",
    dryRun: false,
  };
  let input: string | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      return { kind: "help" };
    }
    if (arg === "--dry-run") {
      options.dryRun = true;
      continue;
    }
    const { flag, value } = splitFlag(arg);
    if (flag === "--shards" || flag === "--out" || flag === "--prefix") {
      let raw = value;
      if (raw === null) {
        raw = takeValue(argv, i + 1, flag);
        i += 1;
      }
      if (flag === "--shards") {
        const count = Number(raw);
        if (!Number.isInteger(count) || count < 1 || count > 512) {
          throw new UsageError(`--shards must be an integer in 1..512, got ${raw}`);
        }
        options.shards = count;
      } else if (flag === "--out") {
        if (raw.length === 0) {
          throw new UsageError("--out must not be empty");
        }
        options.outDir = raw;
      } else {
        if (!/^[A-Za-z0-9._-]+$/.test(raw)) {
          throw new UsageError(`invalid prefix: ${raw}`);
        }
        options.prefix = raw;
      }
      continue;
    }
    if (arg.startsWith("-")) {
      throw new UsageError(`unknown flag: ${arg}`);
    }
    if (input !== null) {
      throw new UsageError(`unexpected argument: ${arg}`);
    }
    input = arg;
  }
  if (input === null) {
    throw new UsageError("missing input file");
  }
  options.input = input;
  return { kind: "run", options };
}
