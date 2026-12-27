import * as vscode from "vscode";
import { LanguageClient, State } from "vscode-languageclient/node";
import { enrichCompletionResult } from "./completion-edit";
import { executablePath, pinyinEnabled } from "./runtime";

export interface LanguageServiceOptions {
  output: vscode.OutputChannel;
}

export interface LanguageServiceController {
  readonly output: vscode.OutputChannel;
  readonly status: vscode.StatusBarItem;
  running(): boolean;
  start(options?: { notify?: boolean }): Promise<void>;
  stop(): Promise<void>;
  restart(): Promise<void>;
  syncVisibility(): void;
}

type ServerVisualState = "starting" | "running" | "stopped" | "disabled" | "failed";

export function createLanguageService({
  output
}: LanguageServiceOptions): LanguageServiceController {
  let client: LanguageClient | undefined;
  let clientWatchers: vscode.FileSystemWatcher[] = [];
  let clientStateSubscription: vscode.Disposable | undefined;
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 20);
  status.command = "yanxu.restartLanguageServer";

  function languageServerEnabled(): boolean {
    return vscode.workspace.getConfiguration("yanxu").get<boolean>("languageServer.enabled", true);
  }

  function running(): boolean {
    return client?.state === State.Running;
  }

  function updateStatus(state: ServerVisualState, detail?: string): void {
    const states: Record<ServerVisualState, readonly [string, string, string]> = {
      starting: ["$(sync~spin) 言序", "言序语言服务正在启动", "请稍候"],
      running: ["$(check) 言序", "言序语言服务已连接", "点击可重启"],
      stopped: ["$(debug-disconnect) 言序", "言序语言服务未连接", "点击可重启"],
      disabled: ["$(circle-slash) 言序", "言序语言服务已停用", "点击可启用"],
      failed: ["$(error) 言序", "言序语言服务启动失败", "点击可重试"]
    };
    const [text, tooltip, action] = states[state] ?? states.stopped;
    status.text = text;
    status.tooltip = detail ? `${tooltip}\n${detail}\n${action}` : `${tooltip}\n${action}`;
  }

  function syncVisibility(): void {
    if (vscode.window.activeTextEditor?.document.languageId === "yanxu") status.show();
    else status.hide();
  }

  function disposeWatchers(): void {
    for (const watcher of clientWatchers) watcher.dispose();
    clientWatchers = [];
  }

  async function stop(): Promise<void> {
    clientStateSubscription?.dispose();
    clientStateSubscription = undefined;
    disposeWatchers();
    if (!client) return;
    const current = client;
    client = undefined;
    await current.stop().catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      output.appendLine(`停止语言服务失败：${message}`);
    });
  }

  async function start({ notify = true }: { notify?: boolean } = {}): Promise<void> {
    await stop();
    if (!languageServerEnabled()) {
      updateStatus("disabled");
      return;
    }

    updateStatus("starting");
    clientWatchers = [
      vscode.workspace.createFileSystemWatcher("**/*.yx"),
      vscode.workspace.createFileSystemWatcher("**/言序.toml"),
      vscode.workspace.createFileSystemWatcher("**/言序.lock")
    ];
    const nextClient = new LanguageClient(
      "yanxuLanguageServer",
      "言序语言服务",
      { command: executablePath(), args: ["语言服务"] },
      {
        documentSelector: [
          { scheme: "file", language: "yanxu" },
          { scheme: "untitled", language: "yanxu" }
        ],
        synchronize: { fileEvents: clientWatchers },
        outputChannel: output,
        middleware: {
          async provideCompletionItem(document, position, context, token, next) {
            const result = await next(document, position, context, token);
            return enrichCompletionResult(result, pinyinEnabled());
          }
        }
      }
    );
    client = nextClient;
    clientStateSubscription = nextClient.onDidChangeState(({ newState }) => {
      if (newState === State.Running) updateStatus("running");
      else if (newState === State.Stopped) updateStatus("stopped");
      else updateStatus("starting");
    });

    try {
      await nextClient.start();
    } catch (error) {
      if (client === nextClient) client = undefined;
      clientStateSubscription?.dispose();
      clientStateSubscription = undefined;
      disposeWatchers();
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      output.appendLine(`启动语言服务失败：${stack ?? message}`);
      updateStatus("failed", message);
      if (!notify) return;
      const choice = await vscode.window.showErrorMessage(
        `无法启动言序语言服务：${message}`,
        "配置路径",
        "查看日志",
        "停用语言服务"
      );
      if (choice === "配置路径") {
        vscode.commands.executeCommand("workbench.action.openSettings", "yanxu.executablePath");
      } else if (choice === "查看日志") {
        output.show();
      } else if (choice === "停用语言服务") {
        vscode.workspace
          .getConfiguration("yanxu")
          .update("languageServer.enabled", false, vscode.ConfigurationTarget.Global);
      }
    }
  }

  async function restart(): Promise<void> {
    if (!languageServerEnabled()) {
      await vscode.workspace
        .getConfiguration("yanxu")
        .update("languageServer.enabled", true, vscode.ConfigurationTarget.Global);
      return;
    }
    await start();
    if (client) vscode.window.showInformationMessage("言序语言服务已重启。");
  }

  return {
    output,
    running,
    start,
    stop,
    restart,
    syncVisibility,
    status
  };
}
