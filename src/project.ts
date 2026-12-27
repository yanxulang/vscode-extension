import * as fs from "node:fs";
import * as path from "node:path";

export const MANIFEST_NAME = "言序.toml";

export type ExistsFn = (filePath: string) => boolean;

export function findManifestDirectory(
  start: string | undefined,
  exists: ExistsFn = fs.existsSync,
  boundary?: string
): string | undefined {
  if (!start) return undefined;
  let current = path.resolve(start);
  const root = path.parse(current).root;
  const stop = boundary ? path.resolve(boundary) : undefined;
  while (true) {
    if (exists(path.join(current, MANIFEST_NAME))) return current;
    if ((stop && current === stop) || current === root) return undefined;
    const parent = path.dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
}

export function hasManifest(
  root: string | undefined,
  exists: ExistsFn = fs.existsSync
): boolean {
  return Boolean(root) && exists(path.join(root as string, MANIFEST_NAME));
}

export function projectRoot(
  start: string | undefined,
  exists: ExistsFn = fs.existsSync,
  boundary?: string
): string | undefined {
  if (!start) return undefined;
  return findManifestDirectory(start, exists, boundary) || path.resolve(start);
}

export function testDirectory(
  start: string | undefined,
  exists: ExistsFn = fs.existsSync
): string | undefined {
  const root = projectRoot(start, exists);
  if (!root) return undefined;
  const spec = path.join(root, "spec");
  return exists(spec) ? spec : root;
}

export function compatibilityDirectory(
  start: string | undefined,
  exists: ExistsFn = fs.existsSync
): string | undefined {
  const root = projectRoot(start, exists);
  return root ? path.join(root, "compat") : undefined;
}
