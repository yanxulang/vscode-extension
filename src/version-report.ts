export interface VersionReport {
  version: string;
  schema_version?: number;
  commit_sha?: string;
  [key: string]: unknown;
}

export function parseVersionReport(stdout: string | undefined): VersionReport | undefined {
  const text = String(stdout || "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  try {
    const value = JSON.parse(text.slice(start, end + 1)) as Partial<VersionReport>;
    return value && typeof value.version === "string" ? (value as VersionReport) : undefined;
  } catch {
    return undefined;
  }
}
