#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatResult } from "./format.js";
import { lintDirectory } from "./index.js";
import type { OutputFormat } from "./types.js";

interface CliArgs {
  help: boolean;
  version: boolean;
  format: OutputFormat;
  maxPathLength: number;
  strict: boolean;
  git: boolean;
  ignore: string[];
  cwd: string;
  targets: string[];
}

const HELP_TEXT = `cross-os-lint — Catch Windows/macOS/Linux filename, case-collision, and path-length bugs.

Usage:
  cross-os-lint [targets...] [options]

Options:
  --format <pretty|json|github>  Output format (default: pretty)
  --max-path <n>                 Max relative path length; 0 disables (default: 200)
  --strict                       Treat warnings (e.g. max-path-length) as errors
  --ignore <glob>                Ignore pattern (repeatable)
  --no-git                       Walk filesystem instead of using git ls-files
  --cwd <dir>                    Working directory to inspect (default: .)
  -h, --help                     Show this help message
  -v, --version                  Show version
`;

function getPackageVersion(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkgPath = join(here, "..", "..", "package.json");
    const parsed = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
    return parsed.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

export function parseArgs(argv: readonly string[]): CliArgs {
  const args: CliArgs = {
    help: false,
    version: false,
    format: "pretty",
    maxPathLength: 200,
    strict: false,
    git: true,
    ignore: [],
    cwd: ".",
    targets: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "-h" || arg === "--help") {
      args.help = true;
    } else if (arg === "-v" || arg === "--version") {
      args.version = true;
    } else if (arg === "--strict") {
      args.strict = true;
    } else if (arg === "--no-git") {
      args.git = false;
    } else if (arg === "--format" || arg.startsWith("--format=")) {
      const val = arg.includes("=") ? arg.slice("--format=".length) : argv[++i];
      if (val !== "pretty" && val !== "json" && val !== "github") {
        throw new Error(`Invalid --format '${val ?? ""}'. Expected pretty, json, or github.`);
      }
      args.format = val;
    } else if (arg === "--max-path" || arg.startsWith("--max-path=")) {
      const raw = arg.includes("=") ? arg.slice("--max-path=".length) : argv[++i];
      const num = Number(raw);
      if (raw === undefined || !Number.isInteger(num) || num < 0) {
        throw new Error(`Invalid --max-path '${raw ?? ""}'. Expected non-negative integer.`);
      }
      args.maxPathLength = num;
    } else if (arg === "--ignore" || arg.startsWith("--ignore=")) {
      const val = arg.includes("=") ? arg.slice("--ignore=".length) : argv[++i];
      if (!val) {
        throw new Error("Missing value for --ignore.");
      }
      args.ignore.push(val);
    } else if (arg === "--cwd" || arg.startsWith("--cwd=")) {
      const val = arg.includes("=") ? arg.slice("--cwd=".length) : argv[++i];
      if (!val) {
        throw new Error("Missing value for --cwd.");
      }
      args.cwd = val;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      args.targets.push(arg);
    }
  }

  return args;
}

export interface CliOutput {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export function runCli(argv: readonly string[], isTty = false): CliOutput {
  let parsed: CliArgs;
  try {
    parsed = parseArgs(argv);
  } catch (err) {
    return {
      exitCode: 2,
      stdout: "",
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    };
  }

  if (parsed.help) {
    return { exitCode: 0, stdout: HELP_TEXT, stderr: "" };
  }
  if (parsed.version) {
    return { exitCode: 0, stdout: `${getPackageVersion()}\n`, stderr: "" };
  }

  try {
    const result = lintDirectory(parsed.cwd, {
      git: parsed.git,
      maxPathLength: parsed.maxPathLength,
      strict: parsed.strict,
      ignore: parsed.ignore,
      targets: parsed.targets,
    });
    const useColor = isTty && !process.env.NO_COLOR;
    const formatted = formatResult(result, parsed.format, useColor);
    return {
      exitCode: result.ok ? 0 : 1,
      stdout: formatted ? formatted + "\n" : "",
      stderr: "",
    };
  } catch (err) {
    return {
      exitCode: 2,
      stdout: "",
      stderr: `Error: ${err instanceof Error ? err.message : String(err)}\n`,
    };
  }
}

function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }
  try {
    const resolvedEntry = realpathSync(entry);
    const resolvedSelf = realpathSync(fileURLToPath(import.meta.url));
    return resolvedSelf === resolvedEntry;
  } catch {
    return false;
  }
}

if (isDirectExecution()) {
  const out = runCli(process.argv.slice(2), Boolean(process.stdout.isTTY));
  if (out.stdout) {
    process.stdout.write(out.stdout);
  }
  if (out.stderr) {
    process.stderr.write(out.stderr);
  }
  process.exitCode = out.exitCode;
}
