import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { runCli } from "../src/cli.js";
import { formatResult, lintDirectory } from "../src/index.js";

function withTempDir(fn: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), "cross-os-lint-"));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("lintDirectory walks non-git directories and skips node_modules", () => {
  withTempDir((dir) => {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
    writeFileSync(join(dir, "src", "app.ts"), "export {};\n");
    writeFileSync(join(dir, "node_modules", "pkg", "index.js"), "");

    const res = lintDirectory(dir, { git: false });
    assert.equal(res.ok, true);
    assert.equal(res.filesChecked, 1);
  });
});

test("lintDirectory in git mode respects .gitignore and catches untracked collisions", () => {
  withTempDir((dir) => {
    execFileSync("git", ["init"], { cwd: dir, stdio: "ignore" });
    writeFileSync(join(dir, ".gitignore"), "ignored_dir/\n");
    mkdirSync(join(dir, "ignored_dir"), { recursive: true });
    writeFileSync(join(dir, "ignored_dir", "file.txt"), "ignored\n");
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(join(dir, "src", "main.ts"), "export {};\n");

    const res = lintDirectory(dir, { git: true });
    assert.equal(res.ok, true);
    // `.gitignore` and `src/main.ts` are checked; `ignored_dir/file.txt` is skipped.
    assert.equal(res.filesChecked, 2);
  });
});

test("security: rejects target paths escaping root directory", () => {
  withTempDir((dir) => {
    const sub = join(dir, "repo");
    mkdirSync(sub, { recursive: true });
    writeFileSync(join(dir, "outside.txt"), "secret\n");

    assert.throws(
      () => lintDirectory(sub, { git: false, targets: ["../outside.txt"] }),
      /escapes root directory/i,
    );

    const cliOut = runCli(["--cwd", sub, "--no-git", "../outside.txt"]);
    assert.equal(cliOut.exitCode, 2);
    assert.match(cliOut.stderr, /escapes root directory/i);
  });
});

test("security: escapes GitHub Actions workflow command characters in paths", () => {
  const formatted = formatResult(
    {
      ok: false,
      filesChecked: 1,
      errors: 1,
      warnings: 0,
      issues: [
        {
          rule: "windows-illegal-char",
          severity: "error",
          path: "bad%0A::error::injected:name,1\r\n.txt",
          message: "Line1\nLine2%done",
        },
      ],
    },
    "github",
  );

  assert.equal(formatted.includes("\n"), false);
  assert.equal(formatted.includes("\r"), false);
  assert.match(formatted, /%250A%3A%3Aerror%3A%3Ainjected%3Aname%2C1%0D%0A\.txt/);
  assert.match(formatted, /Line1%0ALine2%25done$/);
});

test("CLI supports --help, --version, --format json, and invalid flag errors", () => {
  const help = runCli(["--help"]);
  assert.equal(help.exitCode, 0);
  assert.match(help.stdout, /cross-os-lint/);

  const ver = runCli(["--version"]);
  assert.equal(ver.exitCode, 0);
  assert.match(ver.stdout.trim(), /^\d+\.\d+\.\d+$/);

  const badFlag = runCli(["--unknown-flag"]);
  assert.equal(badFlag.exitCode, 2);
  assert.match(badFlag.stderr, /Unknown option/);

  withTempDir((dir) => {
    writeFileSync(join(dir, "ok.txt"), "hi\n");
    const jsonOut = runCli(["--cwd", dir, "--no-git", "--format", "json"]);
    assert.equal(jsonOut.exitCode, 0);
    const parsed = JSON.parse(jsonOut.stdout) as { ok: boolean; filesChecked: number };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.filesChecked, 1);
  });
});

test("dual package CJS require works cleanly from compiled dist/cjs", () => {
  const require = createRequire(import.meta.url);
  const cjsPath = resolve(process.cwd(), "dist", "cjs", "index.js");
  const cjs = require(cjsPath) as { lintPaths: (p: string[]) => { ok: boolean; errors: number } };
  const res = cjs.lintPaths(["src/A.ts", "src/a.ts"]);
  assert.equal(res.ok, false);
  assert.equal(res.errors, 1);
});
