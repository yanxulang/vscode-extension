const test = require("node:test");
const assert = require("node:assert/strict");
const { parseImports } = require("../out/import-links");
const { romanize } = require("../out/pinyin");
const { StandardLibraryCatalog, standardUri } = require("../out/stdlib-catalog");
const { enrichCompletionResult, stdlibInsertText } = require("../out/completion-edit");
const defaultStdlib = require("../resources/standard-library.json");

test("标准库目录支持 28 个模块虚拟文卷与拼音检索", () => {
  const catalog = new StandardLibraryCatalog(defaultStdlib);
  assert.equal(catalog.standardModuleSymbols().length, 28);
  assert.ok(catalog.searchModules("shuxue").some((sym) => sym.name === "数学"));
  assert.ok(catalog.searchModules("wj").some((sym) => sym.name === "文件"));
  const uri = standardUri("数学");
  assert.match(uri, /^yanxu-stdlib:/);
  const doc = catalog.standardContent(uri);
  assert.match(doc, /标准:数学/);
  assert.ok(catalog.membersForModule("数学").length > 0);
});

test("拼音检索和补全中间件为 LSP 补全项补充全拼与首字母", () => {
  const pin = romanize("数学");
  assert.equal(pin.full, "shuxue");
  assert.equal(pin.initials, "sx");
  assert.match(pin.filterText, /shuxue/);
  assert.match(pin.filterText, /sx/);

  const items = [{ label: "数学" }, { label: { label: "长度" } }];
  enrichCompletionResult(items, true);
  assert.match(items[0].filterText, /shuxue/);
  assert.match(items[1].filterText, /changdu/);
});

test("标准库函数插槽文本生成符合中文全角括号规范", () => {
  assert.equal(
    stdlibInsertText({
      name: "读取",
      kind: "function",
      parameters: [{ name: "路径", type: "文" }]
    }),
    "读取（${1:路径}）"
  );
  assert.equal(
    stdlibInsertText({ name: "圆周率", kind: "constant", parameters: [] }),
    "圆周率"
  );
});

test("轻量导入解析识别标准库、包与相对路径导入", () => {
  const source = [
    "// 引「注释忽略.yx」为 忽略；",
    "引「标准:数学」为 数学；",
    "公 引「./工具.yx」取 求和；",
    "引「包:言网/路由」为 路由；"
  ].join("\n");
  const imports = parseImports(source);
  assert.equal(imports.length, 3);
  assert.deepEqual(imports[0], {
    source: "标准:数学",
    line: 1,
    standard: true,
    moduleName: "数学"
  });
  assert.equal(imports[1].source, "./工具.yx");
  assert.equal(imports[1].standard, false);
  assert.equal(imports[2].source, "包:言网/路由");
});
