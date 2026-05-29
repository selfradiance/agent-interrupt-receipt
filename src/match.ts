import path from "node:path";

export class PathValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PathValidationError";
  }
}

export interface PathPattern {
  kind: "exact" | "prefix";
  value: string;
}

export function normalizeActionPath(input: string): string {
  if (input.length === 0) {
    throw new PathValidationError("Path must not be empty.");
  }

  if (
    path.posix.isAbsolute(input) ||
    path.win32.isAbsolute(input) ||
    input.startsWith("\\") ||
    input.startsWith("//")
  ) {
    throw new PathValidationError(`Path must be relative and project-local: ${input}`);
  }

  const normalized = path.posix.normalize(input.replace(/\\/g, "/"));

  if (normalized === "." || normalized === ".." || normalized.startsWith("../")) {
    throw new PathValidationError(`Path must stay within the relative project scope: ${input}`);
  }

  return normalized;
}

export function normalizePathPattern(pattern: string): PathPattern {
  if (pattern.endsWith("/**")) {
    return {
      kind: "prefix",
      value: normalizeActionPath(pattern.slice(0, -3))
    };
  }

  if (pattern.includes("*")) {
    throw new PathValidationError(`Only /** prefix patterns are supported: ${pattern}`);
  }

  return {
    kind: "exact",
    value: normalizeActionPath(pattern)
  };
}

export function pathMatchesPattern(pattern: string, actionPath: string): boolean {
  const normalizedActionPath = normalizeActionPath(actionPath);
  const normalizedPattern = normalizePathPattern(pattern);

  if (normalizedPattern.kind === "exact") {
    return normalizedActionPath === normalizedPattern.value;
  }

  return (
    normalizedActionPath === normalizedPattern.value ||
    normalizedActionPath.startsWith(`${normalizedPattern.value}/`)
  );
}

export function normalizeActionPaths(input: {
  path?: string | undefined;
  paths?: string[] | undefined;
}): string[] {
  const ordered = [input.path, ...(input.paths ?? [])].filter(
    (value): value is string => value !== undefined
  );
  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const item of ordered) {
    const normalizedItem = normalizeActionPath(item);
    if (!seen.has(normalizedItem)) {
      seen.add(normalizedItem);
      normalized.push(normalizedItem);
    }
  }

  return normalized;
}

export function anyActionPathMatches(actionPaths: string[], patterns: string[] = []): boolean {
  return actionPaths.some((actionPath) =>
    patterns.some((pattern) => pathMatchesPattern(pattern, actionPath))
  );
}

export function allActionPathsAllowed(actionPaths: string[], patterns: string[] = []): boolean {
  if (actionPaths.length === 0) {
    return true;
  }

  if (patterns.length === 0) {
    return false;
  }

  return actionPaths.every((actionPath) =>
    patterns.some((pattern) => pathMatchesPattern(pattern, actionPath))
  );
}
