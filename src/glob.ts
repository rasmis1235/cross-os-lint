/**
 * Linear-time, ReDoS-safe glob matcher supporting `*`, `**`, and `?` over POSIX paths.
 */

function matchSegments(patSegs: string[], pi: number, pathSegs: string[], si: number, memo: Map<number, boolean>): boolean {
  const key = pi * (pathSegs.length + 1) + si;
  const cached = memo.get(key);
  if (cached !== undefined) {
    return cached;
  }

  let result = false;
  if (pi === patSegs.length && si === pathSegs.length) {
    result = true;
  } else if (pi < patSegs.length) {
    const pat = patSegs[pi]!;
    if (pat === "**") {
      // `**` matches zero or more path segments.
      result =
        matchSegments(patSegs, pi + 1, pathSegs, si, memo) ||
        (si < pathSegs.length && matchSegments(patSegs, pi, pathSegs, si + 1, memo));
    } else if (si < pathSegs.length && matchSingleSegment(pat, pathSegs[si]!)) {
      result = matchSegments(patSegs, pi + 1, pathSegs, si + 1, memo);
    }
  }

  memo.set(key, result);
  return result;
}

/** Iterative two-pointer wildcard matcher (`*` and `?`) with O(n*m) worst-case time. */
function matchSingleSegment(pattern: string, text: string): boolean {
  let p = 0;
  let t = 0;
  let starIdx = -1;
  let matchIdx = 0;

  while (t < text.length) {
    if (p < pattern.length && (pattern[p] === "?" || pattern[p] === text[t])) {
      p++;
      t++;
    } else if (p < pattern.length && pattern[p] === "*") {
      starIdx = p;
      matchIdx = t;
      p++;
    } else if (starIdx !== -1) {
      p = starIdx + 1;
      matchIdx++;
      t = matchIdx;
    } else {
      return false;
    }
  }

  while (p < pattern.length && pattern[p] === "*") {
    p++;
  }
  return p === pattern.length;
}

export function matchGlob(pattern: string, relPath: string): boolean {
  const normPat = pattern.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  const normPath = relPath.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+$/, "");
  if (!normPat) {
    return false;
  }

  const patSegs = normPat.split("/").filter(Boolean);
  const pathSegs = normPath.split("/").filter(Boolean);

  // If the pattern has no slash (e.g. "*.log" or "dist"), match any path segment or basename.
  if (!normPat.includes("/") && patSegs.length === 1) {
    const single = patSegs[0]!;
    return pathSegs.some((seg) => matchSingleSegment(single, seg));
  }

  return matchSegments(patSegs, 0, pathSegs, 0, new Map());
}

export function isIgnored(relPath: string, patterns: readonly string[]): boolean {
  for (const pat of patterns) {
    if (matchGlob(pat, relPath)) {
      return true;
    }
  }
  return false;
}
