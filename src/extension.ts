import * as vscode from "vscode";
import { registerDebug } from "./debug";
import { registerEditorFeatures } from "./editor-features";
import { type LanguageServiceController, createLanguageService } from "./language-client";
import { registerRunner } from "./runner";
import { executablePath } from "./runtime";
import { StandardLibraryCatalog } from "./stdlib-catalog";
import { registerTesting } from "./testing";
import { registerToolchain } from "./toolchain";

let language: LanguageServiceController | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const output = vscode.window.createOutputChannel("言序语言服务");
  const catalog = new StandardLibraryCatalog();
  language = createLanguageService({ output });
  const toolchain = registerToolchain(context);

  context.subscriptions.push(
    output,
    language.status,
    vscode.commands.registerCommand("yanxu.restartLanguageServer", () => language?.restart()),
    vscode.commands.registerCommand("yanxu.showLanguageServerOutput", () => output.show()),
    vscode.commands.registerCommand("yanxu.refreshStdlibCatalog", async () => {
      const updated = await catalog.refreshFromCli(executablePath());
      if (updated) {
        vscode.window.showInformationMessage(
          `言序标准库目录已刷新（${catalog.standardModuleSymbols().length} 个模块）。`
        );
      } else {
        vscode.window.showWarningMessage("未能从本机 yanxu 刷新标准库目录，继续使用内置快照。");
      }
    }),
    vscode.window.onDidChangeActiveTextEditor(() => {
      language?.syncVisibility();
      toolchain.showStatus();
    }),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("yanxu.executablePath") ||
        event.affectsConfiguration("yanxu.languageServer.enabled")
      ) {
        language?.start();
        toolchain.refresh();
        catalog.refreshFromCli(executablePath()).catch(() => {});
      }
    })
  );

  registerEditorFeatures(context, {
    catalog,
    languageRunning: () => language?.running() ?? false
  });
  registerRunner(context);
  registerDebug(context);
  registerTesting(context);
  language.syncVisibility();
  toolchain.showStatus();

  await Promise.all([
    catalog.refreshFromCli(executablePath()).catch(() => false),
    language.start({ notify: false }),
    toolchain.refresh()
  ]);
}

export async function deactivate(): Promise<void> {
  await language?.stop();
}
