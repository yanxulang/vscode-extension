const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const { parseVersionReport } = require("../out/version-report");
const { normalizeModules, readLiveCatalog } = require("../scripts/update-standard-library");
const fallbackStandardLibrary = require("../resources/standard-library.json");

const YANXU_BIN = process.env.YANXU_BIN || "";
const skipReason = YANXU_BIN ? false : "未设置 YANXU_BIN，跳过真实工具链冒烟测试";

function createFramedRpc(proc) {
  let buffer = Buffer.alloc(0);
  const queue = [];
  const waiters = [];

  proc.stdout.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) break;
      const header = buffer.slice(0, headerEnd).toString("ascii");
      const match = /Content-Length:\s*(\d+)/i.exec(header);
      if (!match) break;
      const contentLength = Number(match[1]);
      const frameEnd = headerEnd + 4 + contentLength;
      if (buffer.length < frameEnd) break;
      const payload = buffer.slice(headerEnd + 4, frameEnd).toString("utf8");
      buffer = buffer.slice(frameEnd);
      const message = JSON.parse(payload);
      if (waiters.length) waiters.shift()(message);
      else queue.push(message);
    }
  });

  return {
    send(message) {
      const payload = Buffer.from(JSON.stringify(message), "utf8");
      proc.stdin.write(`Content-Length: ${payload.length}\r\n\r\n`);
      proc.stdin.write(payload);
    },
    async next(timeoutMs = 8000) {
      if (queue.length) return queue.shift();
      return await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("RPC 等待响应超时")), timeoutMs);
        waiters.push((msg) => {
          clearTimeout(timer);
          resolve(msg);
        });
      });
    },
    async waitFor(predicate, timeoutMs = 8000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const remaining = Math.max(50, deadline - Date.now());
        const message = await this.next(remaining);
        if (predicate(message)) return message;
      }
      throw new Error("未在超时内收到预期协议消息");
    },
  };
}

function waitForExit(proc, timeoutMs = 5000) {
  if (proc.exitCode !== null) return Promise.resolve(proc.exitCode);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error("子进程未按期退出"));
    }, timeoutMs);
    proc.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

test("真实工具链版本报告与标准库动态快照一致", { skip: skipReason }, () => {
  const versionOut = execFileSync(YANXU_BIN, ["版本", "--json"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
  });
  const parsed = parseVersionReport(versionOut);
  assert.ok(parsed, "版本报告应可解析");
  assert.match(parsed.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);

  const live = readLiveCatalog(YANXU_BIN);
  assert.equal(live.modules.length, 28);
  assert.deepEqual(live.modules, normalizeModules(fallbackStandardLibrary));

  if (
    process.env.CI ||
    fs.existsSync(path.join(__dirname, "..", "node_modules", "pinyin-pro"))
  ) {
    const { StandardLibraryCatalog } = require("../out/stdlib-catalog");
    const catalog = new StandardLibraryCatalog(fallbackStandardLibrary);
    catalog.load(live);
    assert.ok(catalog.searchModules("shuxue").some((sym) => sym.name === "数学"));
  }
});

test("真实 LSP 语言服务：诊断、悬停、跳转定义与格式化冒烟", { skip: skipReason }, async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yanxu-vscode-lsp-"));
  const demoFile = path.join(tmpDir, "示例.yx");
  const uri = pathToFileURL(demoFile).toString();
  const initialSource = [
    "法 相加（甲：数，乙：数）：数 则",
    "  归 甲 加 乙；",
    "终",
    "定 总和：数 为 相加（2，3）；",
    "言 总和；",
    "",
  ].join("\n");
  fs.writeFileSync(demoFile, initialSource, "utf8");

  const lsp = spawn(YANXU_BIN, ["语言服务"], { cwd: tmpDir, stdio: ["pipe", "pipe", "pipe"] });
  const rpc = createFramedRpc(lsp);
  try {
    rpc.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        processId: process.pid,
        rootUri: pathToFileURL(tmpDir).toString(),
        capabilities: {},
      },
    });
    const init = await rpc.waitFor((m) => m.id === 1);
    assert.ok(init.result?.capabilities?.hoverProvider);
    assert.ok(init.result?.capabilities?.completionProvider);
    assert.ok(init.result?.capabilities?.definitionProvider);
    assert.ok(init.result?.capabilities?.documentFormattingProvider);

    rpc.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    rpc.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: { uri, languageId: "yanxu", version: 1, text: initialSource },
      },
    });
    const cleanDiag = await rpc.waitFor(
      (m) => m.method === "textDocument/publishDiagnostics" && m.params?.uri === uri
    );
    assert.equal(cleanDiag.params.diagnostics.length, 0);

    // 悬停在“总和”上
    rpc.send({
      jsonrpc: "2.0",
      id: 2,
      method: "textDocument/hover",
      params: { textDocument: { uri }, position: { line: 3, character: 2 } },
    });
    const hover = await rpc.waitFor((m) => m.id === 2);
    assert.match(String(hover.result?.contents?.value || ""), /总和/);

    // 跳转到“相加”定义
    const callChar = initialSource.split("\n")[3].indexOf("相加");
    rpc.send({
      jsonrpc: "2.0",
      id: 3,
      method: "textDocument/definition",
      params: { textDocument: { uri }, position: { line: 3, character: callChar } },
    });
    const def = await rpc.waitFor((m) => m.id === 3);
    const locations = Array.isArray(def.result) ? def.result : def.result ? [def.result] : [];
    assert.ok(locations.length >= 1, "应返回相加定义位置");
    assert.equal(locations[0].range.start.line, 0);

    // 格式化文档
    rpc.send({
      jsonrpc: "2.0",
      id: 4,
      method: "textDocument/formatting",
      params: { textDocument: { uri }, options: { tabSize: 4, insertSpaces: true } },
    });
    const fmt = await rpc.waitFor((m) => m.id === 4);
    assert.ok(Array.isArray(fmt.result) && fmt.result.length > 0);
    assert.match(fmt.result[0].newText, /    归 /);

    // 修改为类型错误并验证诊断上报
    const brokenSource = "定 错：数 为「文本」；\n";
    rpc.send({
      jsonrpc: "2.0",
      method: "textDocument/didChange",
      params: {
        textDocument: { uri, version: 2 },
        contentChanges: [{ text: brokenSource }],
      },
    });
    const errDiag = await rpc.waitFor(
      (m) => m.method === "textDocument/publishDiagnostics" && m.params?.uri === uri
    );
    assert.ok(errDiag.params.diagnostics.length >= 1, "类型错误应产生诊断");

    rpc.send({ jsonrpc: "2.0", id: 5, method: "shutdown", params: null });
    await rpc.waitFor((m) => m.id === 5);
    rpc.send({ jsonrpc: "2.0", method: "exit" });
    const exitCode = await waitForExit(lsp);
    assert.equal(exitCode, 0);
  } finally {
    if (lsp.exitCode === null) lsp.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("真实格式化器 CLI：格式化写回与二次输出幂等冒烟", { skip: skipReason }, () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yanxu-vscode-fmt-"));
  const file = path.join(tmpDir, "格式.yx");
  try {
    fs.writeFileSync(file, "法 算（甲：数）：数 则\n  归 甲 加 1；\n终\n", "utf8");
    execFileSync(YANXU_BIN, ["格", "--写", file], { encoding: "utf8" });
    const formatted = fs.readFileSync(file, "utf8");
    assert.match(formatted, /    归 /);
    const secondPass = execFileSync(YANXU_BIN, ["格", file], { encoding: "utf8" });
    assert.equal(secondPass, formatted, "二次格式化输出应与写回内容完全一致");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("真实 DAP 调试服务：入口暂停、堆栈检查与继续运行输出冒烟", { skip: skipReason }, async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yanxu-vscode-dap-"));
  const file = path.join(tmpDir, "调试.yx");
  fs.writeFileSync(
    file,
    "定 甲：数 为 20;\n定 乙：数 为 22;\n言 甲 加 乙；\n".replace(/;/g, "；"),
    "utf8"
  );

  const dap = spawn(YANXU_BIN, ["调试服务"], { cwd: tmpDir, stdio: ["pipe", "pipe", "pipe"] });
  const rpc = createFramedRpc(dap);
  try {
    rpc.send({ seq: 1, type: "request", command: "initialize", arguments: { adapterID: "yanxu" } });
    const initResp = await rpc.waitFor((m) => m.type === "response" && m.command === "initialize");
    assert.equal(initResp.success, true);

    rpc.send({
      seq: 2,
      type: "request",
      command: "launch",
      arguments: { program: file, stopOnEntry: true },
    });
    const launchResp = await rpc.waitFor((m) => m.type === "response" && m.command === "launch");
    assert.equal(launchResp.success, true);

    rpc.send({ seq: 3, type: "request", command: "configurationDone" });
    const stopped = await rpc.waitFor((m) => m.type === "event" && m.event === "stopped");
    assert.equal(stopped.body?.reason, "entry");

    rpc.send({ seq: 4, type: "request", command: "stackTrace", arguments: { threadId: 1 } });
    const stack = await rpc.waitFor((m) => m.type === "response" && m.command === "stackTrace");
    assert.equal(stack.success, true);
    assert.ok(stack.body?.stackFrames?.length >= 1);
    assert.equal(stack.body.stackFrames[0].line, 1);

    rpc.send({ seq: 5, type: "request", command: "continue", arguments: { threadId: 1 } });
    let capturedOutput = "";
    while (true) {
      const msg = await rpc.next(8000);
      if (msg.type === "event" && msg.event === "output") {
        capturedOutput += String(msg.body?.output || "");
      }
      if (msg.type === "event" && msg.event === "terminated") break;
    }
    assert.match(capturedOutput, /42/);

    rpc.send({ seq: 6, type: "request", command: "disconnect" });
    await rpc.waitFor((m) => m.type === "response" && m.command === "disconnect");
  } finally {
    if (dap.exitCode === null) dap.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("真实多文件 OOP 门面 LSP 与可选工作区符号/VM 调试冒烟", { skip: skipReason }, async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "yanxu-vscode-m4-"));
  const controlsDir = path.join(tmpDir, "controls");
  fs.mkdirSync(controlsDir, { recursive: true });
  const buttonFile = path.join(controlsDir, "button.yx");
  const facadeFile = path.join(tmpDir, "index.yx");
  const appFile = path.join(tmpDir, "app.yx");

  fs.writeFileSync(
    buttonFile,
    "公 类 按钮 则\n    公 域 标题：文 为「确定」；\n    公 法 读标题（）：文 则 归 此.标题；终\n终\n",
    "utf8",
  );
  fs.writeFileSync(
    facadeFile,
    "公 引「controls/button.yx」取 按钮 为 主按钮；\n",
    "utf8",
  );
  const appSource = [
    "引「index.yx」取 主按钮；",
    "定 实：主按钮 为 主按钮（）；",
    "言 实.读标题（）；",
    "",
  ].join("\n");
  fs.writeFileSync(appFile, appSource, "utf8");

  const appUri = pathToFileURL(appFile).toString();
  const buttonUri = pathToFileURL(fs.realpathSync(buttonFile)).toString();
  const lsp = spawn(YANXU_BIN, ["语言服务"], { cwd: tmpDir, stdio: ["pipe", "pipe", "pipe"] });
  const rpc = createFramedRpc(lsp);
  try {
    rpc.send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        processId: process.pid,
        rootUri: pathToFileURL(tmpDir).toString(),
        capabilities: {},
      },
    });
    const init = await rpc.waitFor((m) => m.id === 1);
    const supportsWorkspaceSymbol = Boolean(init.result?.capabilities?.workspaceSymbolProvider);

    rpc.send({ jsonrpc: "2.0", method: "initialized", params: {} });
    rpc.send({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: {
        textDocument: { uri: appUri, languageId: "yanxu", version: 1, text: appSource },
      },
    });
    const diag = await rpc.waitFor(
      (m) => m.method === "textDocument/publishDiagnostics" && m.params?.uri === appUri,
    );
    assert.equal(diag.params.diagnostics.length, 0, "多文件 OOP 门面导入不应报错");

    if (supportsWorkspaceSymbol) {
      rpc.send({
        jsonrpc: "2.0",
        id: 2,
        method: "workspace/symbol",
        params: { query: "按钮" },
      });
      const ws = await rpc.waitFor((m) => m.id === 2);
      assert.ok(
        Array.isArray(ws.result) && ws.result.some((s) => s.name === "按钮"),
        `workspace/symbol 应返回按钮声明：${JSON.stringify(ws.result)}`,
      );

      const useCol = appSource.split("\n")[1].indexOf("主按钮（）");
      rpc.send({
        jsonrpc: "2.0",
        id: 3,
        method: "textDocument/definition",
        params: { textDocument: { uri: appUri }, position: { line: 1, character: useCol } },
      });
      const def = await rpc.waitFor((m) => m.id === 3);
      assert.equal(def.result?.uri, buttonUri, "具名导入成员跳转定义应直达 controls/button.yx");
    }

    rpc.send({ jsonrpc: "2.0", id: 4, method: "shutdown", params: null });
    await rpc.waitFor((m) => m.id === 4);
    rpc.send({ jsonrpc: "2.0", method: "exit" });
    assert.equal(await waitForExit(lsp), 0);

    // 若当前 CLI 支持 VM 运行时调试，一并验证 VM DAP 冒烟
    const dap = spawn(YANXU_BIN, ["调试服务"], { cwd: tmpDir, stdio: ["pipe", "pipe", "pipe"] });
    const dapRpc = createFramedRpc(dap);
    try {
      dapRpc.send({ seq: 1, type: "request", command: "initialize", arguments: { adapterID: "yanxu" } });
      await dapRpc.waitFor((m) => m.type === "response" && m.command === "initialize");
      dapRpc.send({
        seq: 2,
        type: "request",
        command: "launch",
        arguments: { program: appFile, runtime: "vm", stopOnEntry: true },
      });
      const launch = await dapRpc.waitFor((m) => m.type === "response" && m.command === "launch");
      assert.equal(launch.success, true);
      dapRpc.send({ seq: 3, type: "request", command: "configurationDone" });
      const stopped = await dapRpc.waitFor((m) => m.type === "event" && m.event === "stopped");
      assert.equal(stopped.body?.reason, "entry");
      dapRpc.send({ seq: 4, type: "request", command: "continue", arguments: { threadId: 1 } });
      let out = "";
      while (true) {
        const msg = await dapRpc.next(8000);
        if (msg.type === "event" && msg.event === "output") out += String(msg.body?.output || "");
        if (msg.type === "event" && msg.event === "terminated") break;
      }
      assert.match(out, /确定/);
      dapRpc.send({ seq: 5, type: "request", command: "disconnect" });
      await dapRpc.waitFor((m) => m.type === "response" && m.command === "disconnect");
    } finally {
      if (dap.exitCode === null) dap.kill();
    }
  } finally {
    if (lsp.exitCode === null) lsp.kill();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
