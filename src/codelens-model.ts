export interface CodeLensDescriptor {
  title: string;
  command: string;
  line: number;
}

export function looksLikeTest(text: string, filePath?: string): boolean {
  const normalized = String(filePath || "").replaceAll("\\", "/");
  if (/(^|\/)spec\//.test(normalized)) return true;
  return /(^|\n)\s*(?:\/\/|#)\s*(?:期：|预败)/.test(String(text || ""));
}

export function codeLensesFor(
  text: string,
  filePath?: string,
  enabled = true
): CodeLensDescriptor[] {
  if (!enabled) return [];
  const lenses: CodeLensDescriptor[] = [
    { title: "运行", command: "yanxu.runFile", line: 0 },
    { title: "调试", command: "yanxu.startDebugging", line: 0 },
    { title: "检查", command: "yanxu.checkFile", line: 0 }
  ];
  if (looksLikeTest(text, filePath)) {
    lenses.push({ title: "运行测试", command: "yanxu.runCurrentTest", line: 0 });
  }
  return lenses;
}
