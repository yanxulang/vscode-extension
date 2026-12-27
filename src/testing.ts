import * as path from "node:path";
import * as vscode from "vscode";
import { type ProcessRunResult, runProcess } from "./process-run";
import { activeFile, ensureTrusted, executablePath, testingOptions } from "./runtime";
import { type TestReport, clip, matchingCase, parseTestReport } from "./test-report";
import { taskArguments } from "./yanxu-commands";

export function registerTesting(context: vscode.ExtensionContext): void {
  const controller = vscode.tests.createTestController("yanxu", "言序规格");
  const discovered = new Map<string, vscode.TestItem[]>();
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  function leaves(item: vscode.TestItem, into: vscode.TestItem[]): void {
    if (item.children.size > 0) item.children.forEach((child) => leaves(child, into));
    else into.push(item);
  }

  function requestedItems(request: vscode.TestRunRequest): vscode.TestItem[] {
    const included: vscode.TestItem[] = [];
    if (!request.include) controller.items.forEach((item) => leaves(item, included));
    else request.include.forEach((item) => leaves(item, included));
    const excluded: vscode.TestItem[] = [];
    request.exclude?.forEach((item) => leaves(item, excluded));
    const excludedIds = new Set(excluded.map((item) => item.id));
    const seen = new Set<string>();
    return included.filter((item) => {
      if (!item.uri || excludedIds.has(item.id) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }

  function findItem(uri: vscode.Uri): vscode.TestItem | undefined {
    const id = uri.toString();
    let found: vscode.TestItem | undefined;
    const walk = (collection: vscode.TestItemCollection): void => {
      collection.forEach((item) => {
        if (found) return;
        if (item.id === id) found = item;
        else walk(item.children);
      });
    };
    walk(controller.items);
    return found;
  }

  async function discover(): Promise<void> {
    const { pattern } = testingOptions();
    let files: vscode.Uri[] = [];
    try {
      files = await vscode.workspace.findFiles(
        pattern,
        "**/{.git,node_modules,target,dist,out,build}/**",
        2000
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode.window.showWarningMessage(`无法扫描言序规格：${message}`);
      return;
    }
    controller.items.replace([]);
    discovered.clear();
    const roots = new Map<string, vscode.TestItem>();
    for (const file of files) {
      const directory = path.dirname(file.fsPath);
      let root = roots.get(directory);
      if (!root) {
        const folder = vscode.workspace.getWorkspaceFolder(file);
        const label = folder
          ? path.relative(folder.uri.fsPath, directory) || path.basename(directory)
          : directory;
        root = controller.createTestItem(directory, label, vscode.Uri.file(directory));
        root.canResolveChildren = false;
        controller.items.add(root);
        roots.set(directory, root);
        discovered.set(directory, []);
      }
      const item = controller.createTestItem(
        file.toString(),
        path.relative(directory, file.fsPath),
        file
      );
      item.range = new vscode.Range(0, 0, 0, 1);
      root.children.add(item);
      discovered.get(directory)?.push(item);
    }
  }

  function scheduleDiscover(): void {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      discover().catch(() => {});
    }, 200);
  }

  function applyResult(
    run: vscode.TestRun,
    item: vscode.TestItem,
    report: TestReport | undefined,
    result: ProcessRunResult
  ): void {
    if (result.error === "ENOENT") {
      run.errored(item, new vscode.TestMessage("找不到言序程序。请运行“言序：选择言序程序”。"));
      return;
    }
    const fsPath = item.uri?.fsPath || "";
    const entry = report && matchingCase(report, fsPath);
    if (!entry) {
      run.errored(
        item,
        new vscode.TestMessage(
          clip(result.stderr || result.stdout || "测试没有返回可解析的 JSON 报告")
        )
      );
      return;
    }
    const duration = Number(entry.duration_ms);
    const elapsed = Number.isFinite(duration) ? duration : undefined;
    if (entry.passed) run.passed(item, elapsed);
    else run.failed(item, new vscode.TestMessage(clip(entry.detail)), elapsed);
  }

  async function runGroup(
    directory: string,
    items: vscode.TestItem[],
    wholeDirectory: boolean,
    run: vscode.TestRun,
    token: vscode.CancellationToken
  ): Promise<void> {
    const options = testingOptions();
    const plans = wholeDirectory
      ? [{ target: directory, items }]
      : items
          .filter((item): item is vscode.TestItem & { uri: vscode.Uri } => Boolean(item.uri))
          .map((item) => ({ target: item.uri.fsPath, items: [item] }));
    for (const plan of plans) {
      if (token.isCancellationRequested) {
        for (const item of plan.items) run.skipped(item);
        continue;
      }
      for (const item of plan.items) run.started(item);
      const args = taskArguments("test", plan.target, {
        test: {
          json: true,
          timeout: options.timeout,
          jobs: options.jobs || undefined
        }
      });
      const result = await runProcess(executablePath(), args, {
        cwd: path.dirname(plan.target),
        token,
        timeout: Math.min(options.timeout * Math.max(plan.items.length, 1) + 15000, 30 * 60 * 1000)
      });
      if (result.stdout) {
        run.appendOutput(result.stdout.endsWith("\n") ? result.stdout : `${result.stdout}\n`);
      }
      if (result.stderr) {
        run.appendOutput(result.stderr.endsWith("\n") ? result.stderr : `${result.stderr}\n`);
      }
      const report = parseTestReport(result.stdout);
      for (const item of plan.items) applyResult(run, item, report, result);
    }
  }

  async function runTests(
    request: vscode.TestRunRequest,
    token: vscode.CancellationToken
  ): Promise<void> {
    const run = controller.createTestRun(request);
    if (!(await ensureTrusted("运行言序规格前需要信任此工作区。"))) {
      run.end();
      return;
    }
    const items = requestedItems(request);
    const byDirectory = new Map<string, vscode.TestItem[]>();
    for (const item of items) {
      if (!item.uri) continue;
      const directory = path.dirname(item.uri.fsPath);
      const bucket = byDirectory.get(directory) ?? [];
      bucket.push(item);
      byDirectory.set(directory, bucket);
    }
    try {
      for (const [directory, group] of byDirectory) {
        const known = discovered.get(directory) ?? [];
        const wholeDirectory =
          known.length > 0 &&
          known.length === group.length &&
          known.every((item) => group.includes(item));
        await runGroup(directory, group, wholeDirectory, run, token);
      }
    } finally {
      run.end();
    }
  }

  controller.refreshHandler = discover;
  controller.resolveHandler = discover;
  controller.createRunProfile("运行", vscode.TestRunProfileKind.Run, runTests, true);
  const watcher = vscode.workspace.createFileSystemWatcher("**/*.yx");
  context.subscriptions.push(
    controller,
    watcher,
    watcher.onDidCreate(scheduleDiscover),
    watcher.onDidDelete(scheduleDiscover),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("yanxu.testing")) scheduleDiscover();
    }),
    vscode.commands.registerCommand("yanxu.refreshTests", () => discover()),
    vscode.commands.registerCommand("yanxu.runCurrentTest", async () => {
      const file = await activeFile();
      if (!file) return;
      const uri = vscode.Uri.file(file);
      let item = findItem(uri);
      if (!item) {
        item = controller.createTestItem(uri.toString(), path.basename(file), uri);
        item.range = new vscode.Range(0, 0, 0, 1);
        controller.items.add(item);
      }
      const source = new vscode.CancellationTokenSource();
      try {
        await runTests(new vscode.TestRunRequest([item]), source.token);
      } finally {
        source.dispose();
      }
    })
  );
  discover().catch(() => {});
}
