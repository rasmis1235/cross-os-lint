import test from "node:test";
import assert from "node:assert/strict";
import { lintPaths, matchGlob } from "../src/index.js";

test("clean cross-platform paths pass with zero issues", () => {
  const res = lintPaths([
    ".gitignore",
    ".github/workflows/ci.yml",
    "src/index.ts",
    "src/utils/path-helper.ts",
    "README.md",
  ]);
  assert.equal(res.ok, true);
  assert.equal(res.filesChecked, 5);
  assert.equal(res.errors, 0);
  assert.equal(res.warnings, 0);
  assert.deepEqual(res.issues, []);
});

test("detects file case collisions and ignores exact duplicates", () => {
  const res = lintPaths(["src/User.ts", "src/user.ts", "src/User.ts"]);
  assert.equal(res.ok, false);
  assert.equal(res.filesChecked, 2);
  assert.equal(res.errors, 1);
  assert.equal(res.issues[0]?.rule, "case-collision");
  assert.equal(res.issues[0]?.relatedPath, "src/User.ts");
  assert.equal(res.issues[0]?.path, "src/user.ts");
});

test("detects directory case collisions across different files", () => {
  const res = lintPaths(["Src/alpha.ts", "src/beta.ts"]);
  assert.equal(res.ok, false);
  assert.equal(res.errors, 1);
  assert.equal(res.issues[0]?.rule, "case-collision");
  assert.equal(res.issues[0]?.path, "src");
  assert.equal(res.issues[0]?.relatedPath, "Src");
});

test("detects Windows reserved device names without false positives", () => {
  const bad = lintPaths(["con", "src/nul.json", "docs/COM1.md", "aux/index.ts", "lpt²/a.txt"]);
  assert.equal(bad.ok, false);
  assert.equal(bad.errors, 5);
  for (const issue of bad.issues) {
    assert.equal(issue.rule, "windows-reserved-name");
  }

  const good = lintPaths(["icon.png", "console.ts", "file.con", "normal/com10.txt"]);
  assert.equal(good.ok, true);
  assert.equal(good.errors, 0);
});

test("detects Windows-illegal characters including control chars and POSIX backslashes", () => {
  const bad = lintPaths(
    ['a:b.txt', 'what?.md', 'pipe|name.js', 'ctrl\x07.txt', 'weird\\file.txt'],
    { posixInput: true },
  );
  assert.equal(bad.ok, false);
  assert.equal(bad.errors, 5);
  for (const issue of bad.issues) {
    assert.equal(issue.rule, "windows-illegal-char");
  }
});

test("detects trailing dots and trailing spaces in segments", () => {
  const res = lintPaths(["foo.", "dir /file.txt", ".env", ".github/ci.yml"]);
  assert.equal(res.ok, false);
  assert.equal(res.errors, 2);
  assert.equal(res.issues[0]?.rule, "trailing-dot-or-space");
  assert.equal(res.issues[1]?.rule, "trailing-dot-or-space");
});

test("detects segment exceeding 255 UTF-8 bytes", () => {
  const longAscii = "a".repeat(256);
  const longUtf8 = "🚀".repeat(64); // 64 * 4 = 256 bytes
  const res = lintPaths([`dir/${longAscii}.txt`, longUtf8], { maxPathLength: 0 });
  assert.equal(res.ok, false);
  assert.equal(res.errors, 2);
  assert.ok(res.issues.every((i) => i.rule === "segment-too-long"));
});

test("handles max-path-length as warning by default and error in strict mode", () => {
  const longRel = "a/".repeat(105) + "file.ts"; // > 200 chars
  const warnRes = lintPaths([longRel]);
  assert.equal(warnRes.ok, true);
  assert.equal(warnRes.warnings, 1);
  assert.equal(warnRes.errors, 0);
  assert.equal(warnRes.issues[0]?.rule, "max-path-length");

  const strictRes = lintPaths([longRel], { strict: true });
  assert.equal(strictRes.ok, false);
  assert.equal(strictRes.errors, 1);
  assert.equal(strictRes.warnings, 0);

  const disabledRes = lintPaths([longRel], { maxPathLength: 0 });
  assert.equal(disabledRes.ok, true);
  assert.equal(disabledRes.warnings, 0);
});

test("glob matcher supports ** and * and resists ReDoS", () => {
  assert.equal(matchGlob("docs/**/*.md", "docs/api/v1/readme.md"), true);
  assert.equal(matchGlob("*.snap", "test/__snapshots__/a.snap"), true);
  assert.equal(matchGlob("dist/**", "src/index.ts"), false);

  const start = performance.now();
  const pathologicalPattern = "a*a*a*a*a*a*a*a*a*a*b";
  const input = "a".repeat(120) + "c";
  assert.equal(matchGlob(pathologicalPattern, input), false);
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 100, `Expected <100ms, got ${elapsedMs}ms`);
});
