import { discoverFiles } from "./discover.js";
import { lintPaths } from "./rules.js";
import type { DiscoverOptions, LintOptions, LintResult } from "./types.js";

export { lintPaths } from "./rules.js";
export { discoverFiles } from "./discover.js";
export { formatResult } from "./format.js";
export { matchGlob } from "./glob.js";
export type {
  DiscoverOptions,
  LintIssue,
  LintOptions,
  LintResult,
  OutputFormat,
  RuleId,
  Severity,
} from "./types.js";

export function lintDirectory(rootDir: string, options: DiscoverOptions = {}): LintResult {
  const discovered = discoverFiles(rootDir, options);
  const lintOpts: LintOptions = {
    posixInput: discovered.posixInput,
    ...(options.maxPathLength !== undefined ? { maxPathLength: options.maxPathLength } : {}),
    ...(options.strict !== undefined ? { strict: options.strict } : {}),
    ...(options.ignore !== undefined ? { ignore: options.ignore } : {}),
  };
  return lintPaths(discovered.paths, lintOpts);
}
