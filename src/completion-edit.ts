import type * as vscode from "vscode";
import { romanize } from "./pinyin";
import type { StdlibSymbolEntry } from "./stdlib-catalog";

export function completionLabel(item: vscode.CompletionItem | undefined): string {
  if (!item) return "";
  if (typeof item.label === "string") return item.label;
  return item.label?.label || "";
}

export function stdlibInsertText(symbol: Pick<StdlibSymbolEntry, "name" | "kind" | "parameters">): string {
  if (symbol.kind !== "function") return symbol.name;
  const parameters = symbol.parameters ?? [];
  if (!parameters.length) return `${symbol.name}（）`;
  const placeholders = parameters.map((parameter, index) => `\${${index + 1}:${parameter.name}}`);
  return `${symbol.name}（${placeholders.join("，")}）`;
}

export function enrichCompletionResult<
  T extends vscode.CompletionItem[] | vscode.CompletionList | null | undefined
>(result: T, pinyinEnabled: boolean): T {
  const items = Array.isArray(result) ? result : result?.items;
  if (!items || !pinyinEnabled) return result;
  for (const item of items) {
    const label = completionLabel(item);
    if (!label) continue;
    const search = romanize(label).filterText;
    item.filterText = [...new Set([item.filterText, search].filter(Boolean))].join(" ");
  }
  return result;
}
