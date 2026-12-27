# 言序语言 · VS Code

言序编程语言的官方 VS Code 扩展。

当前扩展版本为 `2.0.0`（严格 TypeScript 架构 + `yanxu 语言服务` 单一事实源），同时完全兼容 **言序 `1.5.0 LTS`** 与 **言序 `2.0` 演进系列**。离线标准库快照同步至 28 个核心模块，本机 `yanxu` 可用时会自动从 `yanxu 标准库 --json` 刷新目录。

## 功能

- `.yx` 完整 1.5 / 2.0 语法高亮（含 `枚`、`匹`、`案`、`插「...{expr}...」`、`否则若`、`终了`、`整`、`浮`、`只读列`、`可遍`）、括号配对、折叠、缩进和代码片段；
- 由本机 `yanxu 语言服务`（LSP）统一提供实时诊断、补全、跳转、引用、重命名、悬停、大纲、语义高亮、工作区符号与格式化，不再维护重复的客户端正则索引器；
- 中文、全拼和拼音首字母筛选 LSP 补全项（LSP 不可用时自动回退到内置关键字与标准库目录）；
- 点击 `引「…」` 打开本地/包模块，标准库模块在只读虚拟文卷（`yanxu-stdlib:`）中查看；
- 文卷首行的运行、调试、检查代码透镜；规格文卷另有“运行测试”；
- 编辑器运行菜单：运行文卷、调试、按清单运行包、VM、REPL 选区和当前规格；
- 调试适配器默认采用字节码 VM，支持断点、入口暂停、继续、单步、调用栈、作用域、悬停求值、`args`、`cwd` 与包权限；
- 测试面板中的“言序规格”调用 `yanxu 试 --json`；
- 诊断快速修复支持一键调用 `yanxu 迁移`（含“迁移当前文卷”与“迁移工作区到 2.0”命令）；
- 包清单、包锁、YXB 编译、桌面 Bundle、兼容对照与 API 文档；
- 状态栏显示语言服务与 `yanxu 版本`，支持新建文卷模板、REPL 终端配置和开始使用引导。

## 使用

请先[安装言序命令行](https://yanxu.dev/download/)，然后打开任意 `.yx` 文卷或包含 `言序.toml` 的项目。扩展默认从 `PATH` 查找 `yanxu`；若安装在其他位置，可运行“言序：选择言序程序”或设置 `yanxu.executablePath`。

快捷键：运行文卷是 Ctrl+Alt+R（macOS 为 Cmd+Alt+R），检查是 Ctrl+Alt+C，把选区送入 REPL 是 Ctrl+Alt+Enter。

## 设置

| 设置 | 默认值 | 用途 |
| --- | --- | --- |
| `yanxu.executablePath` | `yanxu` | 言序命令行程序路径 |
| `yanxu.saveBeforeRun` | `true` | 执行、检查、调试或迁移前保存文卷 |
| `yanxu.run.programArgs` | `[]` | 放在 `--` 之后传给程序的参数 |
| `yanxu.codeLens.enabled` | `true` | 文卷首行的运行、调试和检查 |
| `yanxu.testing.specPattern` | `**/spec/**/*.yx` | 规格测试的扫描范围 |
| `yanxu.testing.timeout` | `10000` | 单个规格文卷的超时毫秒 |
| `yanxu.testing.jobs` | `0` | 目录测试并发；0 为 CLI 默认 |
| `yanxu.languageServer.enabled` | `true` | 启动语言服务 |
| `yanxu.completion.pinyin` | `true` | 用全拼或拼音首字母筛选补全 |
| `yanxuLanguageServer.trace.server` | `off` | 语言服务通信日志 |

## 自动发布

每次提交或 Pull Request 都会运行 TypeScript 类型检查、结构校验、单元测试、真实工具链 LSP/DAP 冒烟与 VSIX 打包。更新 `package.json` 与 `package-lock.json` 版本、加入同版本变更记录并推送到 `main` 后，`Auto Release` 会自动创建 `v*` 标签并触发 `Release` 工作流发布 GitHub Release 与 VSIX。

## 问题反馈

请在[扩展仓库](https://github.com/YanXuLang/vscode-extension/issues)报告问题。语言问题请提交到[语言核心仓库](https://github.com/YanXuLang/yanxu/issues)。

完整文档位于 [Fumadocs 文档站](https://docs.yanxu.dev/)。
