export type Severity = "error" | "warning";

export type RuleId =
  | "case-collision"
  | "windows-reserved-name"
  | "windows-illegal-char"
  | "trailing-dot-or-space"
  | "segment-too-long"
  | "max-path-length";

export type OutputFormat = "pretty" | "json" | "github";

export interface LintIssue {
  rule: RuleId;
  severity: Severity;
  path: string;
  message: string;
  relatedPath?: string;
}

export interface LintOptions {
  /** Maximum allowed relative path length in characters (0 disables). Default: 200. */
  maxPathLength?: number;
  /** Treat warnings (such as max-path-length) as errors. Default: false. */
  strict?: boolean;
  /** Glob patterns to ignore (matched against relative POSIX paths). */
  ignore?: string[];
  /** Preserve backslashes as literal filename characters (true for POSIX git ls-files output). */
  posixInput?: boolean;
}

export interface DiscoverOptions extends LintOptions {
  /** Use `git ls-files` when inside a git repository. Default: true. */
  git?: boolean;
  /** Explicit file or directory targets relative to rootDir. */
  targets?: string[];
}

export interface LintResult {
  ok: boolean;
  filesChecked: number;
  errors: number;
  warnings: number;
  issues: LintIssue[];
}
