import { execFile } from "node:child_process";

export interface CancellationLike {
  isCancellationRequested: boolean;
  onCancellationRequested(listener: () => void): unknown;
}

export interface ProcessRunOptions {
  cwd?: string;
  token?: CancellationLike;
  timeout?: number;
  maxBuffer?: number;
}

export interface ProcessRunResult {
  code: number;
  stdout: string;
  stderr: string;
  error: string;
}

export function runProcess(
  command: string,
  args: readonly string[],
  options: ProcessRunOptions = {}
): Promise<ProcessRunResult> {
  const { cwd, token, timeout, maxBuffer = 8 * 1024 * 1024 } = options;
  return new Promise((resolve) => {
    const child = execFile(
      command,
      [...args],
      { cwd, timeout, maxBuffer, encoding: "utf8" },
      (error, stdout, stderr) => {
        const errCode = error && "code" in error ? error.code : undefined;
        resolve({
          code: !error ? 0 : typeof errCode === "number" ? errCode : 1,
          stdout: stdout ?? "",
          stderr: stderr ?? "",
          error: error && typeof errCode !== "number" ? String(errCode || error.message) : ""
        });
      }
    );
    if (!token) return;
    const kill = (): void => {
      child.kill();
    };
    if (token.isCancellationRequested) kill();
    else token.onCancellationRequested(kill);
  });
}
