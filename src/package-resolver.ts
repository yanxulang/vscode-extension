import * as crypto from "node:crypto";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const MANIFEST_NAME = "言序.toml";
const LOCK_NAME = "言序.lock";

export interface LockedPackage {
  id?: string;
  name: string;
  version?: string;
  source: string;
  revision?: string;
  checksum?: string;
  entry: string;
  dependencies: Record<string, string>;
  exports: Record<string, string>;
}

export interface LockDocument {
  rootDependencies: Record<string, string>;
  packages: LockedPackage[];
}

async function exists(file: string): Promise<boolean> {
  return fs
    .stat(file)
    .then((stat) => stat.isFile())
    .catch(() => false);
}

async function findUp(start: string, name: string): Promise<string | undefined> {
  let directory = path.resolve(start);
  while (true) {
    const candidate = path.join(directory, name);
    if (await exists(candidate)) return candidate;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

function parseScalar(value: string | undefined): string {
  const match = String(value || "")
    .trim()
    .match(/^(?:"((?:\\.|[^"])*)"|'([^']*)')/);
  return match ? (match[1] ?? match[2]).replace(/\\"/g, '"').replace(/\\\\/g, "\\") : "";
}

function parseAssignments(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of String(text || "").split(/\r?\n/)) {
    const match = line.match(/^\s*["']?([^="']+?)["']?\s*=\s*(.+)$/);
    if (match) result[match[1].trim()] = parseScalar(match[2]);
  }
  return result;
}

function tableAssignments(text: string, tableName: string): Record<string, string> {
  const result: Record<string, string> = {};
  let current = "";
  for (const line of String(text || "").split(/\r?\n/)) {
    const heading = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (heading) {
      current = heading[1].trim();
      continue;
    }
    if (current !== tableName) continue;
    Object.assign(result, parseAssignments(line));
  }
  return result;
}

export function parseLockDocument(text: string): LockDocument {
  const source = String(text || "");
  const [header, ...blocks] = source.split(/^\s*\[\[package\]\]\s*$/m);
  const rootDependencies = tableAssignments(header, "root_dependencies");
  const packages: LockedPackage[] = [];

  for (const block of blocks) {
    const result: Partial<LockedPackage> & {
      dependencies: Record<string, string>;
      exports: Record<string, string>;
    } = { dependencies: {}, exports: {} };
    let section: "package" | "dependencies" | "exports" = "package";
    for (const line of block.split(/\r?\n/)) {
      const heading = line.match(/^\s*\[package\.(dependencies|exports)\]\s*$/);
      if (heading) {
        section = heading[1] as "dependencies" | "exports";
        continue;
      }
      const assignment = line.match(/^\s*["']?([^="']+?)["']?\s*=\s*(.+)$/);
      if (!assignment) continue;
      const key = assignment[1].trim();
      const value = parseScalar(assignment[2]);
      if (
        section === "package" &&
        (key === "id" ||
          key === "name" ||
          key === "version" ||
          key === "source" ||
          key === "revision" ||
          key === "checksum" ||
          key === "entry")
      ) {
        result[key] = value;
      } else if (section === "dependencies" || section === "exports") {
        result[section][key] = value;
      }
    }
    if (result.name && result.source && result.entry) {
      packages.push(result as LockedPackage);
    }
  }

  return { rootDependencies, packages };
}

export function parseLock(text: string): LockedPackage[] {
  return parseLockDocument(text).packages;
}

function sectionName(line: string): string {
  const match = line.match(/^\s*\[\s*["']?([^\]"']+)["']?\s*\]\s*$/);
  return match ? match[1].trim() : "";
}

export function dependencyPath(manifest: string, packageName: string): string {
  let dependencies = false;
  const lines = String(manifest || "").split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const section = sectionName(line);
    if (section) {
      dependencies = section === "依赖" || section === "dependencies";
      continue;
    }
    if (!dependencies || /^\s*(?:#|$)/.test(line)) continue;
    const assignment = line.match(/^\s*["']?([^="']+?)["']?\s*=\s*(.+)$/);
    if (!assignment || assignment[1].trim() !== packageName) continue;
    let value = assignment[2].trim();
    while (value.startsWith("{") && !value.includes("}") && index + 1 < lines.length) {
      index += 1;
      value += ` ${lines[index].trim()}`;
    }
    if (/^["']/.test(value)) return parseScalar(value);
    const field = value.match(
      /(?:^|[{,]\s*)["']?(?:路径|path)["']?\s*=\s*((?:"(?:\\.|[^"])*")|(?:'[^']*'))/
    );
    return field ? parseScalar(field[1]) : "";
  }
  return "";
}

export function packageEntry(manifest: string): string {
  let packageSection = false;
  for (const line of String(manifest || "").split(/\r?\n/)) {
    const section = sectionName(line);
    if (section) {
      packageSection = section === "包" || section === "package";
      continue;
    }
    if (!packageSection) continue;
    const match = line.match(/^\s*["']?(?:入口|entry)["']?\s*=\s*(.+)$/);
    if (match) return parseScalar(match[1]);
  }
  return "";
}

export function packageExport(manifest: string, exportName?: string): string {
  if (!exportName) return packageEntry(manifest);
  let exportSection = false;
  for (const line of String(manifest || "").split(/\r?\n/)) {
    const section = sectionName(line);
    if (section) {
      exportSection = section === "导出" || section === "exports";
      continue;
    }
    if (!exportSection) continue;
    const match = line.match(/^\s*["']?([^="']+?)["']?\s*=\s*(.+)$/);
    if (match && match[1].trim() === exportName) return parseScalar(match[2]);
  }
  return "";
}

export function shortHash(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 24);
}

function cacheRoot(): string {
  return process.env.YANXU_CACHE || path.join(process.env.HOME || os.homedir(), ".yanxu", "缓存");
}

export function rootFromLocked(manifestRoot: string, locked: Pick<LockedPackage, "name" | "version" | "source">): string {
  if (locked.source.startsWith("path:")) {
    return path.resolve(manifestRoot, locked.source.slice(5));
  }
  if (locked.source.startsWith("git:")) {
    const url = locked.source.slice(4);
    return path.join(cacheRoot(), "git", shortHash(url));
  }
  if (locked.source.startsWith("registry:")) {
    const registry = locked.source.slice(9);
    const version = locked.version || "";
    if (registry.startsWith("file://")) {
      return path.join(fileURLToPath(registry), locked.name, version);
    }
    if (path.isAbsolute(registry)) return path.join(registry, locked.name, version);
    return path.join(cacheRoot(), "registry", shortHash(registry), locked.name, version);
  }
  return "";
}

async function resolveFromManifest(
  manifestPath: string,
  packageName: string,
  exportName: string
): Promise<string | undefined> {
  const root = path.dirname(manifestPath);
  const manifest = await fs.readFile(manifestPath, "utf8");
  const relative = dependencyPath(manifest, packageName);
  if (!relative) return undefined;
  const resolvedDependencyPath = path.resolve(root, relative);
  const dependencyStat = await fs.stat(resolvedDependencyPath).catch(() => undefined);
  const dependencyRoot = dependencyStat?.isFile()
    ? path.dirname(resolvedDependencyPath)
    : resolvedDependencyPath;
  const dependencyManifestPath = path.join(dependencyRoot, MANIFEST_NAME);
  if (!(await exists(dependencyManifestPath))) return undefined;
  const dependencyManifest = await fs.readFile(dependencyManifestPath, "utf8");
  const entry =
    packageExport(dependencyManifest, exportName || "默认") ||
    (!exportName ? packageEntry(dependencyManifest) : "");
  if (!entry) return undefined;
  const candidate = path.join(dependencyRoot, entry);
  return (await exists(candidate)) ? candidate : undefined;
}

export async function resolvePackageImport(
  currentFsPath: string | undefined,
  source: string
): Promise<string | undefined> {
  if (!currentFsPath || !String(source).startsWith("包:")) return undefined;
  const [packageName, ...exportParts] = String(source).slice(2).split("/");
  const exportName = exportParts.join("/");
  if (!packageName) return undefined;
  const manifestPath = await findUp(path.dirname(currentFsPath), MANIFEST_NAME);
  if (!manifestPath) return undefined;
  const root = path.dirname(manifestPath);
  const lockPath = path.join(root, LOCK_NAME);
  if (await exists(lockPath)) {
    const lock = parseLockDocument(await fs.readFile(lockPath, "utf8"));
    const lockedId = lock.rootDependencies[packageName];
    const locked = lockedId
      ? lock.packages.find((entry) => entry.id === lockedId)
      : Object.keys(lock.rootDependencies).length === 0
        ? lock.packages.find((entry) => entry.name === packageName)
        : undefined;
    if (locked) {
      const resolvedRoot = rootFromLocked(root, locked);
      const resolvedStat = resolvedRoot ? await fs.stat(resolvedRoot).catch(() => undefined) : undefined;
      const packageRoot = resolvedStat?.isFile() ? path.dirname(resolvedRoot) : resolvedRoot;
      const entry = exportName ? locked.exports?.[exportName] : locked.exports?.["默认"] || locked.entry;
      const candidate = packageRoot && entry ? path.join(packageRoot, entry) : "";
      if (candidate && (await exists(candidate))) return candidate;
      return undefined;
    }
  }
  return resolveFromManifest(manifestPath, packageName, exportName);
}

export function resolveImportCandidates(currentFsPath: string, source: string): string[] {
  if (!currentFsPath || !source || source.startsWith("标准:") || source.startsWith("包:")) {
    return [];
  }
  const base = path.resolve(path.dirname(currentFsPath), source);
  const candidates = [base];
  if (!base.endsWith(".yx")) {
    candidates.push(`${base}.yx`, path.join(base, "主.yx"));
  }
  return candidates;
}
