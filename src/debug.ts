import * as vscode from "vscode";
import { activeFile, ensureTrusted, executablePath } from "./runtime";

export type DebugRuntimeMode = "vm" | "interpreter";

export interface YanxuDebugConfiguration extends vscode.DebugConfiguration {
  type: "yanxu";
  request: "launch";
  name: string;
  program: string;
  stopOnEntry?: boolean;
  runtime?: DebugRuntimeMode;
  args?: string[];
  cwd?: string;
  usePackagePermissions?: boolean;
}

function launchConfig(
  program: string,
  stopOnEntry: boolean,
  runtime: DebugRuntimeMode = "vm"
): YanxuDebugConfiguration {
  return {
    type: "yanxu",
    request: "launch",
    name:
      runtime === "interpreter"
        ? "调试当前言序文卷（1.x 兼容模式）"
        : stopOnEntry
          ? "调试当前言序文卷并在入口暂停"
          : "调试当前言序文卷",
    program,
    stopOnEntry,
    runtime
  };
}

async function startDebugging(): Promise<void> {
  if (!(await ensureTrusted("调试言序文卷前需要信任此工作区。"))) return;
  const file = await activeFile();
  if (!file) return;
  const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
  await vscode.debug.startDebugging(folder, launchConfig(file, false));
}

export function registerDebug(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.debug.registerDebugConfigurationProvider("yanxu", {
      provideDebugConfigurations(): vscode.DebugConfiguration[] {
        return [
          launchConfig("${file}", false, "vm"),
          launchConfig("${file}", true, "vm")
        ];
      },
      resolveDebugConfiguration(
        _folder: vscode.WorkspaceFolder | undefined,
        config: vscode.DebugConfiguration
      ): vscode.DebugConfiguration | undefined {
        if (!config.type && !config.request && !config.name) {
          Object.assign(config, launchConfig("${file}", false, "vm"));
        }
        if (!config.program) {
          const editor = vscode.window.activeTextEditor;
          if (!editor || editor.document.languageId !== "yanxu" || editor.document.isUntitled) {
            return undefined;
          }
          config.program = editor.document.fileName;
        }
        config.type ||= "yanxu";
        config.request ||= "launch";
        if (typeof config.stopOnEntry !== "boolean") config.stopOnEntry = false;
        if (config.runtime !== "vm" && config.runtime !== "interpreter") config.runtime = "vm";
        if (config.args !== undefined && !Array.isArray(config.args)) delete config.args;
        if (config.cwd !== undefined && typeof config.cwd !== "string") delete config.cwd;
        if (
          config.usePackagePermissions !== undefined &&
          typeof config.usePackagePermissions !== "boolean"
        ) {
          delete config.usePackagePermissions;
        }
        return config;
      }
    }),
    vscode.debug.registerDebugAdapterDescriptorFactory("yanxu", {
      createDebugAdapterDescriptor(): vscode.DebugAdapterDescriptor {
        return new vscode.DebugAdapterExecutable(executablePath(), ["调试服务"]);
      }
    }),
    vscode.commands.registerCommand("yanxu.startDebugging", startDebugging)
  );
}
