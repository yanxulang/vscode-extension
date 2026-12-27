export type LanguageSymbolKind = "keyword" | "type" | "constant" | "function" | "module";

export interface LanguageSymbol {
  label: string;
  kind: LanguageSymbolKind;
  detail: string;
  documentation: string;
  signature?: string;
  parameters?: readonly string[];
  insertText?: string;
}

export interface SignatureResult extends LanguageSymbol {
  signature: string;
  parameters: readonly string[];
  activeParameter: number;
}

export const KEYWORDS: readonly LanguageSymbol[] = (
  [
    ["令", "声明可改写变量"],
    ["定", "声明不可改写绑定"],
    ["置", "改写已有变量或字段"],
    ["为", "连接名称与初始值"],
    ["言", "输出表达式的值"],
    ["若", "开始条件分支"],
    ["则", "开始语句块"],
    ["否则若", "开始链式条件分支（2.0，等价于 或若）"],
    ["或若", "开始链式条件分支（2.0，否则若 的简写）"],
    ["否则", "开始备用条件分支"],
    ["终", "结束当前语句块"],
    ["当", "开始条件循环"],
    ["逐", "遍历容器或遍器"],
    ["于", "指定迭代来源"],
    ["跳出", "立即结束当前循环（2.0）"],
    ["继续", "跳过本次迭代剩余语句进入下一轮循环（2.0）"],
    ["异", "声明返回任务的异步函数"],
    ["候", "等待任务并取得结果"],
    ["法", "声明函数或方法"],
    ["归", "从函数返回值"],
    ["类", "声明类"],
    ["枚", "声明代数数据类型枚举（2.0）"],
    ["匹", "开始模式匹配表达式或语句（2.0）"],
    ["案", "声明模式匹配分支（2.0）"],
    ["承", "指定父类"],
    ["父", "绑定当前定义类的直接父类方法"],
    ["协", "声明结构协议"],
    ["纳", "声明类纳入协议"],
    ["域", "声明类字段"],
    ["公", "声明公开成员"],
    ["私", "声明私有成员"],
    ["只", "声明只读字段"],
    ["静", "声明静态成员"],
    ["引", "导入文件或标准模块"],
    ["取", "从目标模块具名导入或公开重导出成员（[公] 引「路径」取 成员 [为 别名]；）"],
    ["试", "开始错误捕获块"],
    ["救", "处理结构化错误"],
    ["终了", "定义无论成功或异常都执行的清理块（2.0）"],
    ["抛", "抛出错误"],
    ["插", "字符串插值前缀（2.0，插「结果：{值}」）"],
    ["是", "判断值是否符合类型并支持分支收窄"],
    ["整除", "精确 64 位整数除法运算符（2.0，等价于 //）"],
    ["且", "逻辑与运算"],
    ["或", "逻辑或运算"],
    ["非", "逻辑非运算"]
  ] as const
).map(([label, documentation]) => ({
  label,
  kind: "keyword",
  detail: "言序关键字",
  documentation
}));

export const TYPES: readonly LanguageSymbol[] = (
  [
    ["整", "64 位有符号整数类型（2.0，支持无精度损失位运算与安全溢出检查）"],
    ["浮", "64 位 IEEE-754 浮点数类型（2.0）"],
    ["数", "数字联合类型（2.0 中等价于 整|浮）"],
    ["文", "UTF-8 文字类型"],
    ["理", "逻辑类型"],
    ["空", "空值类型"],
    ["列", "可变有序容器（2.0 须显式参数化，如 列<整>）"],
    ["只读列", "协变零开销只读列表视图（2.0，如 只读列<数>）"],
    ["可遍", "协变可迭代序列协议（2.0，如 可遍<文>）"],
    ["元", "不可变有序元组容器（如 元<整，文>）"],
    ["典", "键值映射容器（2.0 须显式参数化，如 典<文，整>）"],
    ["遍器", "惰性迭代器"],
    ["任务", "异步任务及其结果类型"],
    ["法", "函数类型"],
    ["类", "类类型"],
    ["枚", "枚举代数数据类型（2.0）"],
    ["协", "结构协议类型"],
    ["对象", "对象类型"],
    ["模块", "模块类型"],
    ["误", "结构化错误类型"],
    ["字节串", "不可变任意二进制数据类型"],
    ["套接字", "TCP/UDP 宿主资源类型"],
    ["任意", "任意值类型"]
  ] as const
).map(([label, documentation]) => ({
  label,
  kind: "type",
  detail: "言序类型",
  documentation
}));

export const CONSTANTS: readonly LanguageSymbol[] = [
  { label: "真", kind: "constant", detail: "理", documentation: "逻辑真值。" },
  { label: "假", kind: "constant", detail: "理", documentation: "逻辑假值。" },
  { label: "空", kind: "constant", detail: "空", documentation: "表示没有值。" },
  { label: "此", kind: "constant", detail: "当前实例", documentation: "引用当前类实例。" }
];

const BUILTIN_SPECS: readonly (readonly [string, string, readonly string[], string])[] = [
  ["时刻", "时刻（）：数", [], "取得当前时间。"],
  ["长度", "长度（值：任意）：整", ["值"], "取得文字或容器的元素数量。"],
  ["类型", "类型（值：任意）：文", ["值"], "取得值的运行时类型名称。"],
  ["转整", "转整（值：数|文|理）：整", ["值"], "将数值、文字或逻辑值转换为 64 位整数（2.0）。"],
  ["转浮", "转浮（值：数|文）：浮", ["值"], "将数值或文字转换为 64 位浮点数（2.0）。"],
  ["追加", "追加（容器：列<甲>，值：甲）：列<甲>", ["容器", "值"], "向列尾追加一个值。"],
  ["弹出", "弹出（容器：列<甲>）：甲", ["容器"], "移除并返回列尾元素。"],
  ["有键", "有键（容器：典<甲，乙>，键：甲）：理", ["容器", "键"], "判断典中是否存在指定键。"],
  ["插入", "插入（容器：列<甲>，位置：数，值：甲）：列<甲>", ["容器", "位置", "值"], "在列的指定位置插入值。"],
  ["删除", "删除（容器：列<甲>，位置：数）：甲", ["容器", "位置"], "删除并返回列中指定位置的值。"],
  ["键列", "键列（容器：典<甲，乙>）：列<甲>", ["容器"], "返回典的全部键。"],
  ["值列", "值列（容器：典<甲，乙>）：列<乙>", ["容器"], "返回典的全部值。"],
  ["遍", "遍（值：可遍<甲>）：遍器<甲>", ["值"], "把可迭代值转换为遍器。"],
  ["续", "续（遍器：遍器<甲>）：元<理，甲?>", ["遍器"], "取得遍器的下一个值。"],
  ["范围", "范围（起：数，止：数）：遍器<整>", ["起", "止"], "创建半开数字范围。"],
  ["步进范围", "步进范围（起：数，止：数，步：数）：遍器<整>", ["起", "止", "步"], "创建带步长的半开数字范围。"],
  ["映射", "映射（来源：可遍<甲>，变换：法（甲）：乙）：遍器<乙>", ["来源", "变换"], "惰性转换可迭代值。"],
  ["筛选", "筛选（来源：可遍<甲>，条件：法（甲）：理）：遍器<甲>", ["来源", "条件"], "惰性保留满足条件的值。"],
  ["折叠", "折叠（来源：可遍<甲>，初值：乙，合并：法（乙，甲）：乙）：乙", ["来源", "初值", "合并"], "把序列聚合成一个值。"],
  ["排序", "排序（来源：可遍<甲>）：列<甲>", ["来源"], "返回排序后的新列。"],
  ["按排序", "按排序（来源：可遍<甲>，键法：法（甲）：乙）：列<甲>", ["来源", "键法"], "按键函数稳定排序并返回新列。"],
  ["反转", "反转（来源：可遍<甲>）：列<甲>", ["来源"], "返回逆序的新列。"],
  ["包含", "包含（来源：可遍<甲>，值：甲）：理", ["来源", "值"], "判断来源是否包含指定值。"],
  ["寻找", "寻找（来源：可遍<甲>，条件：法（甲）：理）：元<理，甲?>", ["来源", "条件"], "寻找首个满足条件的值。"],
  ["取消", "取消（任务：任务<甲>）：理", ["任务"], "取消尚未开始的任务。"],
  ["任务状态", "任务状态（任务：任务<甲>）：文", ["任务"], "取得待行、运行、完成、失败或取消状态。"],
  ["并候", "并候（任务列：只读列<任务<甲>>）：列<甲>", ["任务列"], "结构化并发等待任务列；失败时取消余下任务。"]
];

export const BUILTINS: readonly LanguageSymbol[] = BUILTIN_SPECS.map(
  ([label, signature, parameters, documentation]) => ({
    label,
    kind: "function",
    detail: signature,
    signature,
    parameters,
    documentation,
    insertText:
      parameters.length === 0
        ? `${label}（）`
        : `${label}（${parameters.map((parameter, index) => `\${${index + 1}:${parameter}}`).join("，")}）`
  })
);

export const STANDARD_MODULES: readonly LanguageSymbol[] = [
  "文字", "数学", "时间", "文件", "JSON", "网络", "测试", "路径", "环境", "哈希", "编码", "统计", "CSV",
  "随机", "标识", "模板", "校验", "Base64", "正则", "URL", "日期", "套接字", "字节", "进程", "资源",
  "位运算", "整64", "任务"
].map((label) => ({
  label,
  kind: "module",
  detail: `标准:${label}`,
  documentation: `言序标准库“${label}”模块。`
}));

const SYMBOLS: readonly LanguageSymbol[] = [...KEYWORDS, ...TYPES, ...CONSTANTS, ...BUILTINS];
const SYMBOL_BY_LABEL = new Map<string, LanguageSymbol>(SYMBOLS.map((entry) => [entry.label, entry]));
const BUILTIN_BY_LABEL = new Map<string, LanguageSymbol>(BUILTINS.map((entry) => [entry.label, entry]));

export function completionEntries(linePrefix: string): readonly LanguageSymbol[] {
  if (/标准\s*[:：][^」”"]*$/.test(linePrefix)) return STANDARD_MODULES;
  if (/[：:|<]\s*[^\s：:|<，,]*$/.test(linePrefix)) return TYPES;
  return SYMBOLS;
}

export function lookupLanguageSymbol(label: string): LanguageSymbol | undefined {
  return SYMBOL_BY_LABEL.get(label);
}

export interface CallContext {
  qualifier: string;
  name: string;
  activeParameter: number;
}

export function callAt(sourcePrefix: string): CallContext | undefined {
  let depth = 0;
  let opening = -1;
  for (let index = sourcePrefix.length - 1; index >= 0; index -= 1) {
    const character = sourcePrefix[index];
    if (character === "）" || character === ")") depth += 1;
    else if (character === "（" || character === "(") {
      if (depth === 0) {
        opening = index;
        break;
      }
      depth -= 1;
    }
  }
  if (opening < 0) return undefined;

  const before = sourcePrefix.slice(0, opening);
  const fullName = before.match(/([^\s（）()【】\[\]{}，,:：；;"“”「」]+)\s*$/)?.[1];
  if (!fullName) return undefined;
  const dot = fullName.lastIndexOf(".");
  const qualifier = dot >= 0 ? fullName.slice(0, dot) : "";
  const name = dot >= 0 ? fullName.slice(dot + 1) : fullName;
  if (!name) return undefined;

  let activeParameter = 0;
  depth = 0;
  for (const character of sourcePrefix.slice(opening + 1)) {
    if ("（(【[{".includes(character)) depth += 1;
    else if ("）)】]}".includes(character)) depth = Math.max(0, depth - 1);
    else if ((character === "，" || character === ",") && depth === 0) activeParameter += 1;
  }
  return { qualifier, name, activeParameter };
}

export function signatureAt(sourcePrefix: string): SignatureResult | undefined {
  const call = callAt(sourcePrefix);
  if (!call || call.qualifier) return undefined;
  const builtin = BUILTIN_BY_LABEL.get(call.name);
  if (!builtin || !builtin.signature || !builtin.parameters) return undefined;
  return {
    ...builtin,
    signature: builtin.signature,
    parameters: builtin.parameters,
    activeParameter: Math.min(call.activeParameter, Math.max(0, builtin.parameters.length - 1))
  };
}
