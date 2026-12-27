import * as path from "node:path";
import * as vscode from "vscode";
import { findManifestDirectory } from "./project";
import { TRUSTED_TASKS } from "./yanxu-commands";

export interface TestingOptions {
  timeout: number;
  jobs: number;
  pattern: string;
}

export interface YanxuTaskDefinition extends vscode.TaskDefinition {
  type: "yanxu";
  command: string;
  target?: string;
}

export function configuration(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("yanxu");
}

export function executablePath(): string {
  const configured = configuration().get<string>("executablePath", "yanxu");
  return typeof configured === "string" && configured.trim() ? configured.trim() : "yanxu";
}

export function programArgs(): string[] {
  const args = configuration().get<unknown[]>("run.programArgs", []);
  return Array.isArray(args)
    ? args.map((item) => String(item)).filter((item) => item.length > 0)
    : [];
}

export function testingOptions(): TestingOptions {
  const timeout = configuration().get<number>("testing.timeout", 10000);
  const jobs = configuration().get<number>("testing.jobs", 0);
  const pattern = configuration().get<string>("testing.specPattern", "**/spec/**/*.yx");
  return {
    timeout: Number.isInteger(timeout) && timeout > 0 ? timeout : 10000,
    jobs: Number.isInteger(jobs) && jobs > 0 ? jobs : 0,
    pattern: typeof pattern === "string" && pattern.trim() ? pattern.trim() : "**/spec/**/*.yx"
  };
}

export function codeLensEnabled(): boolean {
  return configuration().get<boolean>("codeLens.enabled", true) !== false;
}

export function pinyinEnabled(): boolean {
  return configuration().get<boolean>("completion.pinyin", true) !== false;
}

export function activeEditor(): vscode.TextEditor | undefined {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "yanxu") {
    vscode.window.showWarningMessage("请先打开一个言序文卷（.yx）。");
    return undefined;
  }
  return editor;
}

export async function activeFile(): Promise<string | undefined> {
  const editor = activeEditor();
  if (!editor) return undefined;
  if (editor.document.isUntitled) {
    vscode.window.showWarningMessage("请先保存当前言序文卷。");
    return undefined;
  }
  if (configuration().get<boolean>("saveBeforeRun", true)) {
    const saved = await editor.document.save();
    if (!saved) {
      vscode.window.showErrorMessage("文卷未能保存，已取消命令。");
      return undefined;
    }
  }
  return editor.document.fileName;
}

export function workspaceRoot(uri?: vscode.Uri): string | undefined {
  if (uri) {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder) return folder.uri.fsPath;
  }
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

export function projectStart(): string | undefined {
  const uri = vscode.window.activeTextEditor?.document.uri;
  if (uri?.scheme === "file") {
    const folder = workspaceRoot(uri);
    return (
      findManifestDirectory(path.dirname(uri.fsPath), undefined, folder) ||
      folder ||
      path.dirname(uri.fsPath)
    );
  }
  return workspaceRoot();
}

export async function ensureTrusted(
  message = "运行言序代码前需要信任此工作区。"
): Promise<boolean> {
  if (vscode.workspace.isTrusted) return true;
  const workspaceWithTrust = vscode.workspace as typeof vscode.workspace & {
    requestWorkspaceTrust?: (options: { message: string }) => Thenable<boolean | undefined>;
  };
  if (typeof workspaceWithTrust.requestWorkspaceTrust !== "function") return false;
  return (await workspaceWithTrust.requestWorkspaceTrust({ message })) === true;
}

export async function ensureTaskTrusted(command: string): Promise<boolean> {
  if (!TRUSTED_TASKS.has(command)) return true;
  return ensureTrusted();
}

export function createTask(
  definition: YanxuTaskDefinition,
  label: string,
  args: readonly string[],
  cwd?: string
): vscode.Task {
  const execution = new vscode.ShellExecution(executablePath(), [...args], cwd ? { cwd } : undefined);
  const scope =
    cwd && !String(cwd).includes("${")
      ? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(cwd)) ?? vscode.TaskScope.Workspace
      : vscode.TaskScope.Workspace;
  const task = new vscode.Task(definition, scope, label, "yanxu", execution);
  task.presentationOptions = {
    reveal: vscode.TaskRevealKind.Always,
    panel: vscode.TaskPanelKind.Dedicated,
    clear: false
  };
  task.problemMatchers = ["$yanxu", "$yanxu-deprecation"];
  if (definition.command === "test") task.group = vscode.TaskGroup.Test;
  if (definition.command === "compile" || definition.command === "bundle") {
    task.group = vscode.TaskGroup.Build;
  }
  return task;
}
