import { isIgnored } from "./glob.js";
import type { LintIssue, LintOptions, LintResult } from "./types.js";

const DEFAULT_MAX_PATH_LENGTH = 200;
const MAX_SEGMENT_BYTES = 255;

const WINDOWS_RESERVED_RE = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/i;
// eslint-disable-next-line no-control-regex
const WINDOWS_ILLEGAL_CHAR_RE = /[<>:"|?*\x00-\x1f\\]/;

function normalizePath(raw: string, posixInput: boolean): string {
  let p = posixInput ? raw : raw.replace(/\\/g, "/");
  p = p.replace(/^\.\//, "").replace(/\/+$/, "");
  return p;
}

function formatCharDescription(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  if (code < 0x20) {
    return `control character (0x${code.toString(16).padStart(2, "0")})`;
  }
  return `'${ch}'`;
}

export function lintPaths(paths: readonly string[], options: LintOptions = {}): LintResult {
  const maxPathLength = options.maxPathLength ?? DEFAULT_MAX_PATH_LENGTH;
  const strict = options.strict ?? false;
  const ignorePatterns = options.ignore ?? [];
  const posixInput = options.posixInput ?? false;

  const uniquePaths: string[] = [];
  const seenExact = new Set<string>();

  for (const raw of paths) {
    const norm = normalizePath(raw, posixInput);
    if (!norm || norm === ".") {
      continue;
    }
    if (ignorePatterns.length > 0 && isIgnored(norm, ignorePatterns)) {
      continue;
    }
    if (!seenExact.has(norm)) {
      seenExact.add(norm);
      uniquePaths.push(norm);
    }
  }

  // Sort deterministically so collision reports and CI output never vary by filesystem order.
  uniquePaths.sort();

  const issues: LintIssue[] = [];
  const seenFiles = new Map<string, string>();
  const seenDirs = new Map<string, string>();
  const reportedDirCollisions = new Set<string>();

  for (const relPath of uniquePaths) {
    const segments = relPath.split("/").filter((s) => s.length > 0);
    if (segments.length === 0) {
      continue;
    }

    // 1. Check directory prefixes for case collisions (e.g. `Src/a.ts` vs `src/b.ts`).
    for (let i = 0; i < segments.length - 1; i++) {
      const dirPrefix = segments.slice(0, i + 1).join("/");
      const lowerDir = dirPrefix.toLowerCase();
      const prevDir = seenDirs.get(lowerDir);
      if (prevDir === undefined) {
        seenDirs.set(lowerDir, dirPrefix);
      } else if (prevDir !== dirPrefix) {
        const collisionKey = `${prevDir}\0${dirPrefix}`;
        if (!reportedDirCollisions.has(collisionKey)) {
          reportedDirCollisions.add(collisionKey);
          issues.push({
            rule: "case-collision",
            severity: "error",
            path: dirPrefix,
            relatedPath: prevDir,
            message: `Directory case collision with '${prevDir}' (breaks Windows/macOS checkouts).`,
          });
        }
      }
    }

    // 2. Check full file path for case collisions (e.g. `User.ts` vs `user.ts`).
    const lowerFile = relPath.toLowerCase();
    const prevFile = seenFiles.get(lowerFile);
    if (prevFile === undefined) {
      seenFiles.set(lowerFile, relPath);
    } else {
      issues.push({
        rule: "case-collision",
        severity: "error",
        path: relPath,
        relatedPath: prevFile,
        message: `File case collision with '${prevFile}' (overwrites on Windows/macOS).`,
      });
    }

    // 3. Validate each path segment for cross-OS portability rules.
    for (const seg of segments) {
      const illegalMatch = WINDOWS_ILLEGAL_CHAR_RE.exec(seg);
      if (illegalMatch) {
        issues.push({
          rule: "windows-illegal-char",
          severity: "error",
          path: relPath,
          message: `Segment '${seg}' contains Windows-illegal ${formatCharDescription(illegalMatch[0])}.`,
        });
      }

      if (seg !== "." && seg !== ".." && (seg.endsWith(".") || seg.endsWith(" "))) {
        issues.push({
          rule: "trailing-dot-or-space",
          severity: "error",
          path: relPath,
          message: `Segment '${seg}' ends with a dot or space (invalid on Windows).`,
        });
      }

      const trimmed = seg.replace(/[. ]+$/, "");
      const stem = trimmed.split(".")[0] ?? "";
      if (WINDOWS_RESERVED_RE.test(stem)) {
        issues.push({
          rule: "windows-reserved-name",
          severity: "error",
          path: relPath,
          message: `Segment '${seg}' uses Windows reserved device name '${stem}'.`,
        });
      }

      const byteLen = Buffer.byteLength(seg, "utf8");
      if (byteLen > MAX_SEGMENT_BYTES) {
        issues.push({
          rule: "segment-too-long",
          severity: "error",
          path: relPath,
          message: `Segment '${seg}' is ${byteLen} UTF-8 bytes (exceeds 255-byte filesystem limit).`,
        });
      }
    }

    // 4. Relative path length guard for Windows MAX_PATH (260 chars minus typical clone prefix).
    if (maxPathLength > 0 && relPath.length > maxPathLength) {
      issues.push({
        rule: "max-path-length",
        severity: strict ? "error" : "warning",
        path: relPath,
        message: `Relative path is ${relPath.length} chars (exceeds ${maxPathLength}; risks Windows MAX_PATH failures).`,
      });
    }
  }

  let errors = 0;
  let warnings = 0;
  for (const issue of issues) {
    if (issue.severity === "error") {
      errors++;
    } else {
      warnings++;
    }
  }

  return {
    ok: errors === 0,
    filesChecked: uniquePaths.length,
    errors,
    warnings,
    issues,
  };
}
