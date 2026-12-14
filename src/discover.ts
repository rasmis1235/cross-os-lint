import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { isIgnored } from "./glob.js";
import type { DiscoverOptions } from "./types.js";

const DEFAULT_WALK_SKIP = new Set([".git", "node_modules"]);

function isInsideRoot(rootResolved: string, candidateResolved: string): boolean {
  if (candidateResolved === rootResolved) {
    return true;
  }
  const prefix = rootResolved.endsWith(sep) ? rootResolved : rootResolved + sep;
  return candidateResolved.startsWith(prefix);
}

function toPosixRelative(rootDir: string, fullPath: string): string {
  const rel = relative(rootDir, fullPath);
  return sep === "/" ? rel : rel.split(sep).join("/");
}

function tryGitLsFiles(rootDir: string): string[] | null {
  try {
    const inside = execFileSync("git", ["rev-parse", "--is-inside-work-tree"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (inside !== "true") {
      return null;
    }

    const buf = execFileSync(
      "git",
      ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
      {
        cwd: rootDir,
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );

    const out: string[] = [];
    let start = 0;
    for (let i = 0; i < buf.length; i++) {
      if (buf[i] === 0) {
        if (i > start) {
          out.push(buf.subarray(start, i).toString("utf8"));
        }
        start = i + 1;
      }
    }
    if (start < buf.length) {
      out.push(buf.subarray(start).toString("utf8"));
    }
    return out;
  } catch {
    return null;
  }
}

function walkDirectory(
  rootResolved: string,
  startDir: string,
  ignorePatterns: readonly string[],
): string[] {
  const results: string[] = [];
  const visitedRealDirs = new Set<string>();
  const stack: string[] = [startDir];

  while (stack.length > 0) {
    const current = stack.pop()!;
    let realCurrent: string;
    try {
      realCurrent = realpathSync(current);
    } catch {
      continue;
    }

    if (!isInsideRoot(rootResolved, realCurrent) || visitedRealDirs.has(realCurrent)) {
      continue;
    }
    visitedRealDirs.add(realCurrent);

    const entries = readdirSync(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(current, entry.name);
      const relPosix = toPosixRelative(rootResolved, fullPath);

      if (DEFAULT_WALK_SKIP.has(entry.name)) {
        continue;
      }
      if (ignorePatterns.length > 0 && isIgnored(relPosix, ignorePatterns)) {
        continue;
      }

      if (entry.isDirectory()) {
        stack.push(fullPath);
      } else if (entry.isFile() || entry.isSymbolicLink()) {
        // Record symlinks as paths without recursing into symlinked directories.
        results.push(relPosix);
      }
    }
  }

  return results;
}

export interface DiscoveredFiles {
  paths: string[];
  posixInput: boolean;
}

export function discoverFiles(rootDir: string, options: DiscoverOptions = {}): DiscoveredFiles {
  const rootResolved = realpathSync(resolve(rootDir));
  const useGit = options.git ?? true;
  const ignorePatterns = options.ignore ?? [];
  const targets = options.targets ?? [];

  if (useGit && targets.length === 0) {
    const gitFiles = tryGitLsFiles(rootResolved);
    if (gitFiles !== null) {
      return { paths: gitFiles, posixInput: true };
    }
  }

  if (targets.length === 0) {
    return {
      paths: walkDirectory(rootResolved, rootResolved, ignorePatterns),
      posixInput: false,
    };
  }

  const results: string[] = [];
  for (const target of targets) {
    const resolvedTarget = resolve(rootResolved, target);
    const stat = lstatSync(resolvedTarget);
    let realTarget: string;
    try {
      realTarget = realpathSync(resolvedTarget);
    } catch {
      realTarget = resolvedTarget;
    }
    if (!isInsideRoot(rootResolved, resolvedTarget) || !isInsideRoot(rootResolved, realTarget)) {
      throw new Error(`Target path escapes root directory: ${target}`);
    }

    if (stat.isDirectory()) {
      results.push(...walkDirectory(rootResolved, resolvedTarget, ignorePatterns));
    } else {
      results.push(toPosixRelative(rootResolved, resolvedTarget));
    }
  }

  return { paths: results, posixInput: false };
}
