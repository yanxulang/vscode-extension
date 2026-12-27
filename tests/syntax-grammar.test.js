const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.resolve(__dirname, "..");
const grammar = JSON.parse(
  fs.readFileSync(path.join(root, "syntaxes/yanxu.tmLanguage.json"), "utf8"),
);

grammar.name = "yanxu";
grammar.aliases = ["yx", "言序"];

const fixture = `引「标准:JSON」为 JSON；
公 类 示例 则
    公 域 名：文；

    法 读取（次数：数）：文 则
        # “若然”是普通标识符，不是关键字。
        定 若然：理 为 真；
        若 次数 不小于 1 且 若然 则
            归 JSON.序列化（{「名」：此.名}）；
        终
        试
            抛「失败」；
        救 错误 则
            归「空」；
        终
    终
终

定 值：文|空 为 示例（）；
言 值；`;

function explainedScopes(tokens) {
  const scopes = new Map();
  for (const line of tokens) {
    for (const token of line) {
      for (const explanation of token.explanation ?? []) {
        const names = explanation.scopes.map((scope) => scope.scopeName);
        const previous = scopes.get(explanation.content) ?? [];
        scopes.set(explanation.content, [...previous, ...names]);
      }
    }
  }
  return scopes;
}

test("言序语法覆盖真实词法类别和围栏别名", async () => {
  const { createHighlighter } = await import("shiki");
  const highlighter = await createHighlighter({
    themes: ["github-light"],
    langs: [grammar],
  });

  try {
    for (const language of ["yanxu", "yx", "言序"]) {
      const result = highlighter.codeToTokens(fixture, {
        lang: language,
        theme: "github-light",
        includeExplanation: true,
      });
      const scopes = explainedScopes(result.tokens);

      assert.ok(scopes.get("引")?.includes("keyword.control.import.yanxu"));
      assert.ok(scopes.get("类")?.includes("storage.type.class.yanxu"));
      assert.ok(scopes.get("读取")?.includes("entity.name.function.yanxu"));
      assert.ok(scopes.get("序列化")?.includes("entity.name.function.call.yanxu"));
      assert.ok(scopes.get("文")?.includes("support.type.yanxu"));
      assert.ok(scopes.get("真")?.includes("constant.language.yanxu"));
      assert.ok(scopes.get("1")?.includes("constant.numeric.yanxu"));
      assert.ok(scopes.get("不小于")?.includes("keyword.operator.yanxu"));
      assert.ok(scopes.get("失败")?.includes("string.quoted.double.corner.yanxu"));
      assert.ok(scopes.get("；")?.includes("punctuation.yanxu"));

      const plainIdentifierScopes = scopes.get("若然") ?? [];
      assert.deepEqual(
        [...new Set(plainIdentifierScopes)],
        ["source.yanxu", "variable.other.readwrite.yanxu"],
      );
    }

    // 上下文关键字“取”：在具名成员导入与公开重导出中为导入关键字，在方法名/变量名中保持普通标识符语义
    const memberImportFixture = [
      "公 引「./控件/按钮.yx」取 按钮，复选框 为 勾选框；",
      "引「./模型.yx」取 订单 作 业务订单；",
      "类 盒子 则",
      "    法 取（键：文）：数 则",
      "        定 取：数 为 1；",
      "        归 取；",
      "    终",
      "终",
    ].join("\n");
    const memberResult = highlighter.codeToTokens(memberImportFixture, {
      lang: "yanxu",
      theme: "github-light",
      includeExplanation: true,
    });
    const lineScopes = (lineIndex) => explainedScopes([memberResult.tokens[lineIndex]]);
    const importLine0 = lineScopes(0);
    assert.ok(importLine0.get("公")?.includes("keyword.control.yanxu"));
    assert.ok(importLine0.get("引")?.includes("keyword.control.import.yanxu"));
    assert.ok(importLine0.get("取")?.includes("keyword.control.import.yanxu"));
    assert.ok(importLine0.get("为")?.includes("keyword.control.import.yanxu"));

    const importLine1 = lineScopes(1);
    assert.ok(importLine1.get("取")?.includes("keyword.control.import.yanxu"));
    assert.ok(importLine1.get("作")?.includes("keyword.control.import.yanxu"));

    const methodLine = lineScopes(3);
    assert.ok(methodLine.get("取")?.includes("entity.name.function.yanxu"));
    assert.equal(methodLine.get("取")?.includes("keyword.control.import.yanxu"), false);

    const varLine = lineScopes(4);
    assert.ok(varLine.get("取")?.includes("variable.other.readwrite.yanxu"));
    assert.equal(varLine.get("取")?.includes("keyword.control.import.yanxu"), false);

    // 言序 2.0 语法：枚举、模式匹配、字符串插值、整/浮/只读列、否则若/跳出/继续/终了
    const v2Fixture = [
      "枚 结果<甲，乙> 则",
      "    成（值：甲）；",
      "终",
      "法 演示（项：只读列<整>，数额：浮）：文 则",
      "    定 标：整 为 10 整除 3；",
      "    若 标 == 3 则",
      "        言 插「数值={标}」；",
      "    否则若 标 > 0 则",
      "        跳出；",
      "    终",
      "    归 匹 结果.成（标） 则",
      "        案 结果.成（值） => 插「ok:{值}」；",
      "    终；",
      "终"
    ].join("\n");
    const v2Result = highlighter.codeToTokens(v2Fixture, {
      lang: "yanxu",
      theme: "github-light",
      includeExplanation: true,
    });
    const v2Scopes = explainedScopes(v2Result.tokens);
    assert.ok(v2Scopes.get("枚")?.includes("storage.type.enum.yanxu"));
    assert.ok(v2Scopes.get("只读列")?.includes("support.type.yanxu"));
    assert.ok(v2Scopes.get("整")?.includes("support.type.yanxu"));
    assert.ok(v2Scopes.get("浮")?.includes("support.type.yanxu"));
    assert.ok(v2Scopes.get("整除")?.includes("keyword.operator.yanxu"));
    assert.ok(v2Scopes.get("否则若")?.includes("keyword.control.yanxu"));
    assert.ok(v2Scopes.get("跳出")?.includes("keyword.control.yanxu"));
    assert.ok(v2Scopes.get("匹")?.includes("keyword.control.yanxu"));
    assert.ok(v2Scopes.get("案")?.includes("keyword.control.yanxu"));
    assert.ok(v2Scopes.get("=>")?.includes("keyword.operator.yanxu"));
    assert.ok(v2Scopes.get("插")?.includes("storage.type.string.yanxu"));
  } finally {
    highlighter.dispose();
  }
});
