# Changelog

## 0.1.0 - 2026-12-14

- Initial release.
- Added rules: `case-collision` (files & directories), `windows-reserved-name`, `windows-illegal-char`, `trailing-dot-or-space`, `segment-too-long`, and `max-path-length`.
- Added CLI (`--format pretty|json|github`, `--max-path`, `--strict`, `--ignore`, `--no-git`, `--cwd`) and programmatic API (`lintPaths`, `lintDirectory`).
- Dual ESM + CJS + TypeScript declarations with zero runtime dependencies.
