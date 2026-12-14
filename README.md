# cross-os-lint

Catch Windows/macOS/Linux filename, case-collision, reserved-name, and path-length bugs in CI before they break a teammate's checkout.

- **Zero runtime dependencies**
- **Fast:** uses `git ls-files -z` when inside a Git repo (automatically skipping `.gitignore` entries) or safe iterative filesystem walks with `--no-git`
- **CI-ready:** supports `--format pretty`, `--format json`, and `--format github` annotations
- **Dual ESM + CJS + TypeScript types**

## Install / Quick Start

Run instantly with `npx`:

```bash
npx cross-os-lint
```

Or add to `devDependencies`:

```bash
npm install -D cross-os-lint
```

```json
{
  "scripts": {
    "lint:paths": "cross-os-lint"
  }
}
```

## What It Checks

| Rule | Default Severity | What It Catches |
|---|---|---|
| `case-collision` | `error` | File or directory names differing only by case (e.g. `User.ts` + `user.ts`, or `Src/a.ts` + `src/b.ts`) |
| `windows-reserved-name` | `error` | Reserved device names in any path segment (`CON`, `PRN`, `AUX`, `NUL`, `COM1`–`COM9`, `LPT1`–`LPT9`, including extensions like `con.txt`) |
| `windows-illegal-char` | `error` | Characters invalid on Windows (`<`, `>`, `:`, `"`, `|`, `?`, `*`, ASCII control chars `0x00`–`0x1F`, and literal `\` in POSIX filenames) |
| `trailing-dot-or-space` | `error` | Path segments ending with `.` or space `' '` |
| `segment-too-long` | `error` | Any single filename/directory exceeding 255 UTF-8 bytes |
| `max-path-length` | `warning` (`error` with `--strict`) | Relative path length exceeding threshold (default `200`, leaving room for clone prefix under Windows' 260-char `MAX_PATH`) |

## CLI Options

```text
cross-os-lint [targets...] [options]

  --format <pretty|json|github>  Output format (default: pretty)
  --max-path <n>                 Max relative path length; 0 disables (default: 200)
  --strict                       Treat warnings (e.g. max-path-length) as errors
  --ignore <glob>                Ignore pattern (repeatable)
  --no-git                       Walk filesystem instead of using git ls-files
  --cwd <dir>                    Working directory to inspect (default: .)
  -h, --help                     Show help
  -v, --version                  Show version
```

## GitHub Actions Example

```yaml
- uses: actions/checkout@v4
- run: npx cross-os-lint --format github --strict
```

## Programmatic API

```ts
import { lintDirectory, lintPaths } from "cross-os-lint";

const memResult = lintPaths(["src/User.ts", "src/user.ts"]);
if (!memResult.ok) {
  console.error(memResult.issues);
}

const repoResult = lintDirectory(".", { maxPathLength: 200, strict: true });
```

## Why Not Other Tools?

- `ls-lint` enforces naming conventions (`camelCase`, `kebab-case`), not cross-OS filesystem hazards like `CON`, trailing dots, `MAX_PATH`, or directory case collisions.
- `case-police` checks spelling/casing of brand words inside source text, not repository paths.
- `cross-os-lint` focuses solely on filesystem & Git checkout portability across Windows, macOS, and Linux with zero runtime dependencies.

## License

MIT
