import type { LintIssue, LintResult, OutputFormat } from "./types.js";

function escapeGithubData(value: string): string {
  return value.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

function escapeGithubProp(value: string): string {
  return escapeGithubData(value).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

function formatPretty(result: LintResult, useColor: boolean): string {
  const red = (s: string) => (useColor ? `\x1b[31m${s}\x1b[0m` : s);
  const yellow = (s: string) => (useColor ? `\x1b[33m${s}\x1b[0m` : s);
  const green = (s: string) => (useColor ? `\x1b[32m${s}\x1b[0m` : s);
  const dim = (s: string) => (useColor ? `\x1b[2m${s}\x1b[0m` : s);

  const lines: string[] = [];
  for (const issue of result.issues) {
    const tag = issue.severity === "error" ? red("error") : yellow("warn ");
    lines.push(`${tag} ${dim(`[${issue.rule}]`)} ${issue.path}`);
    lines.push(`      ${issue.message}`);
  }

  if (lines.length > 0) {
    lines.push("");
  }

  const summary = `Checked ${result.filesChecked} file(s): ${result.errors} error(s), ${result.warnings} warning(s).`;
  lines.push(result.ok ? green(summary) : red(summary));
  return lines.join("\n");
}

function formatGithub(issues: readonly LintIssue[]): string {
  return issues
    .map((issue) => {
      const level = issue.severity === "error" ? "error" : "warning";
      const file = escapeGithubProp(issue.path);
      const title = escapeGithubProp(issue.rule);
      const msg = escapeGithubData(issue.message);
      return `::${level} file=${file},title=${title}::${msg}`;
    })
    .join("\n");
}

export function formatResult(
  result: LintResult,
  format: OutputFormat,
  useColor = false,
): string {
  switch (format) {
    case "json":
      return JSON.stringify(result, null, 2);
    case "github":
      return formatGithub(result.issues);
    case "pretty":
      return formatPretty(result, useColor);
  }
}
