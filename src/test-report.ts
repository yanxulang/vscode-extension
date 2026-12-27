import * as path from "node:path";

export interface TestCaseReport {
  path: string;
  passed: boolean;
  status?: string;
  detail?: string;
  duration_ms?: number;
}

export interface TestReport {
  tests: TestCaseReport[];
}

export function clip(text: string | undefined, limit = 4000): string {
  const value = String(text || "");
  return value.length > limit ? `${value.slice(0, limit)}\n…` : value;
}

export function parseTestReport(stdout: string | undefined): TestReport | undefined {
  const text = String(stdout || "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;
  let report: unknown;
  try {
    report = JSON.parse(text.slice(start, end + 1));
  } catch {
    return undefined;
  }
  if (!report || typeof report !== "object" || !Array.isArray((report as TestReport).tests)) {
    return undefined;
  }
  return report as TestReport;
}

export function samePath(left: string | undefined, right: string | undefined): boolean {
  if (typeof left !== "string" || typeof right !== "string" || !left || !right) return false;
  return path.normalize(path.resolve(left)) === path.normalize(path.resolve(right));
}

export function matchingCase(
  report: TestReport | undefined,
  file: string
): TestCaseReport | undefined {
  return report?.tests?.find((entry) => typeof entry?.path === "string" && samePath(entry.path, file));
}
