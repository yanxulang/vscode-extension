import * as fs from "node:fs";
import * as vscode from "vscode";
import { codeLensesFor } from "./codelens-model";
import { stdlibInsertText } from "./completion-edit";
import { importLinkRanges, parseImports } from "./import-links";
import {
  type LanguageSymbol,
  callAt,
  completionEntries,
  lookupLanguageSymbol,
  signatureAt
} from "./language-features";
import { resolveImportCandidates, resolvePackageImport } from "./package-resolver";
import { romanize } from "./pinyin";
import { codeLensEnabled, pinyinEnabled } from "./runtime";
import {
  type StandardLibraryCatalog,
  type StdlibSymbolEntry,
  standardUri
} from "./stdlib-catalog";

export interface EditorFeaturesDependencies {
  catalog: StandardLibraryCatalog;
  languageRunning(): boolean;
}

function completionKind(kind: string): vscode.CompletionItemKind {
  const table: Record<string, vscode.CompletionItemKind> = {
    keyword: vscode.CompletionItemKind.Keyword,
    type: vscode.CompletionItemKind.Class,
    class: vscode.CompletionItemKind.Class,
    interface: vscode.CompletionItemKind.Interface,
    function: vscode.CompletionItemKind.Function,
    method: vscode.CompletionItemKind.Method,
    field: vscode.CompletionItemKind.Field,
    variable: vscode.CompletionItemKind.Variable,
    parameter: vscode.CompletionItemKind.Variable,
    constant: vscode.CompletionItemKind.Constant,
    module: vscode.CompletionItemKind.Module
  };
  return table[kind] ?? vscode.CompletionItemKind.Text;
}

function languageDocumentation(entry: LanguageSymbol): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  if (entry.signature) markdown.appendCodeblock(entry.signature, "yanxu");
  else markdown.appendMarkdown(`**${entry.label}** — ${entry.detail}\n\n`);
  markdown.appendMarkdown(entry.documentation);
  return markdown;
}

function stdlibDocumentation(symbol: StdlibSymbolEntry): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  markdown.appendCodeblock(symbol.detail || symbol.name, "yanxu");
  if (symbol.documentation) markdown.appendMarkdown(`\n${symbol.documentation}`);
  if (symbol.container) markdown.appendMarkdown(`\n\n归属：**${symbol.container}**`);
  return markdown;
}

function wordRange(
  document: vscode.TextDocument,
  position: vscode.Position
): vscode.Range | undefined {
  return document.getWordRangeAtPosition(position, /[^\s（）()【】\[\]{}，,:：.；;"“”「」]+/);
}

function qualifierBefore(document: vscode.TextDocument, range: vscode.Range): string {
  const prefix = document.lineAt(range.start.line).text.slice(0, range.start.character);
  return prefix.match(/([^\s（）()【】\[\]{}，,:：.；;"“”「」]+)\s*\.\s*$/)?.[1] ?? "";
}

function stdlibAliasMap(text: string): Map<string, string> {
  const aliases = new Map<string, string>();
  for (const line of String(text || "").split(/\r?\n/)) {
    const match = line.match(
      /^\s*(?:公\s+)?引\s*[「“"]标准\s*[:：]\s*([^」”"]+)[」”"]\s*(?:为|作)\s*([^\s；;，,]+)/
    );
    if (match) {
      aliases.set(match[2].trim(), match[1].trim());
    }
  }
  return aliases;
}

function stdlibLocation(symbol: StdlibSymbolEntry): vscode.Location {
  const uri = vscode.Uri.parse(symbol.location.uri);
  const start = new vscode.Position(symbol.location.line, symbol.location.character);
  const end = new vscode.Position(symbol.location.line, symbol.location.endCharacter);
  return new vscode.Location(uri, new vscode.Range(start, end));
}

async function resolveImportTarget(
  document: vscode.TextDocument,
  source: string,
  standard: boolean,
  moduleName: string
): Promise<string> {
  if (standard && moduleName) return standardUri(moduleName);
  if (document.uri.scheme !== "file") return "";
  if (source.startsWith("包:")) {
    const resolved = await resolvePackageImport(document.uri.fsPath, source);
    return resolved ? vscode.Uri.file(resolved).toString() : "";
  }
  const candidate = resolveImportCandidates(document.uri.fsPath, source).find((file) =>
    fs.existsSync(file)
  );
  return candidate ? vscode.Uri.file(candidate).toString() : "";
}

export function registerEditorFeatures(
  context: vscode.ExtensionContext,
  { catalog, languageRunning }: EditorFeaturesDependencies
): void {
  const lensesChanged = new vscode.EventEmitter<void>();

  function serverRunning(): boolean {
    return languageRunning();
  }

  context.subscriptions.push(
    lensesChanged,
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("yanxu.codeLens")) lensesChanged.fire();
    }),
    // Offline fallback completion provider when `yanxu 语言服务` is disabled or unavailable.
    // When LSP is running, `yanxu 语言服务` is the single source of truth (with pinyin enrichment
    // applied in language-client.ts middleware).
    vscode.languages.registerCompletionItemProvider(
      "yanxu",
      {
        provideCompletionItems(document, position) {
          if (serverRunning()) return undefined;
          const linePrefix = document.lineAt(position.line).text.slice(0, position.character);
          const usePinyin = pinyinEnabled();

          const memberMatch = linePrefix.match(
            /([^\s（）()【】\[\]{}，,:：.；;"“”「」]+)\s*\.\s*[^\s（）()【】\[\]{}，,:：.；;"“”「」]*$/
          );
          if (memberMatch) {
            const aliases = stdlibAliasMap(document.getText());
            const modName = aliases.get(memberMatch[1]) || memberMatch[1];
            const members = catalog.membersForModule(modName);
            if (members.length > 0) {
              return members.map((symbol) => {
                const item = new vscode.CompletionItem(symbol.name, completionKind(symbol.kind));
                item.detail = symbol.detail;
                item.documentation = stdlibDocumentation(symbol);
                item.sortText = `0-${symbol.name}`;
                item.filterText = usePinyin ? symbol.filterText : symbol.name;
                const snippet = stdlibInsertText(symbol);
                item.insertText =
                  symbol.kind === "function" ? new vscode.SnippetString(snippet) : snippet;
                return item;
              });
            }
          }

          return completionEntries(linePrefix).map((entry) => {
            const item = new vscode.CompletionItem(entry.label, completionKind(entry.kind));
            item.detail = entry.detail;
            item.documentation = languageDocumentation(entry);
            item.sortText = `${entry.kind === "function" ? "1" : "2"}-${entry.label}`;
            item.filterText = usePinyin ? romanize(entry.label).filterText : entry.label;
            if (entry.insertText) item.insertText = new vscode.SnippetString(entry.insertText);
            return item;
          });
        }
      },
      "：",
      ":",
      "|",
      "."
    ),
    vscode.languages.registerHoverProvider("yanxu", {
      provideHover(document, position) {
        const range = wordRange(document, position);
        if (!range) return undefined;
        const name = document.getText(range);
        const entry = lookupLanguageSymbol(name);
        if (entry) return new vscode.Hover(languageDocumentation(entry), range);
        if (serverRunning()) return undefined;
        const qualifier = qualifierBefore(document, range);
        if (qualifier) {
          const aliases = stdlibAliasMap(document.getText());
          const modName = aliases.get(qualifier) || qualifier;
          const member = catalog.findMember(modName, name);
          if (member) return new vscode.Hover(stdlibDocumentation(member), range);
        }
        return undefined;
      }
    }),
    vscode.languages.registerSignatureHelpProvider(
      "yanxu",
      {
        provideSignatureHelp(document, position) {
          const start = new vscode.Position(Math.max(0, position.line - 20), 0);
          const source = document.getText(new vscode.Range(start, position));
          const entry = signatureAt(source);
          if (entry) {
            const signature = new vscode.SignatureInformation(entry.signature, entry.documentation);
            signature.parameters = entry.parameters.map(
              (parameter) => new vscode.ParameterInformation(parameter)
            );
            const help = new vscode.SignatureHelp();
            help.signatures = [signature];
            help.activeSignature = 0;
            help.activeParameter = entry.activeParameter;
            return help;
          }
          const call = callAt(source);
          if (!call || !call.qualifier) return undefined;
          const aliases = stdlibAliasMap(document.getText());
          const modName = aliases.get(call.qualifier) || call.qualifier;
          const member = catalog.findMember(modName, call.name);
          if (!member) return undefined;
          const signature = new vscode.SignatureInformation(
            member.detail || member.name,
            member.documentation
          );
          signature.parameters = member.parameters.map(
            (parameter) =>
              new vscode.ParameterInformation(
                parameter.type ? `${parameter.name}：${parameter.type}` : parameter.name
              )
          );
          const help = new vscode.SignatureHelp();
          help.signatures = [signature];
          help.activeSignature = 0;
          help.activeParameter = Math.min(
            call.activeParameter,
            Math.max(0, signature.parameters.length - 1)
          );
          return help;
        }
      },
      "（",
      "(",
      "，",
      ","
    ),
    // Virtual stdlib definition provider (complements `yanxu 语言服务`, which handles all file symbols).
    vscode.languages.registerDefinitionProvider("yanxu", {
      provideDefinition(document, position) {
        const range = wordRange(document, position);
        if (!range) return undefined;
        const name = document.getText(range);
        const aliases = stdlibAliasMap(document.getText());
        const qualifier = qualifierBefore(document, range);
        if (qualifier) {
          const modName = aliases.get(qualifier) || qualifier;
          const member = catalog.findMember(modName, name);
          if (member) return stdlibLocation(member);
        } else {
          const modName = aliases.get(name);
          if (modName) {
            const mod = catalog.findModule(modName);
            if (mod) return stdlibLocation(mod);
          }
        }
        return undefined;
      }
    }),
    vscode.workspace.registerTextDocumentContentProvider("yanxu-stdlib", {
      provideTextDocumentContent(uri) {
        return catalog.standardContent(uri.toString());
      }
    }),
    vscode.languages.registerDocumentLinkProvider("yanxu", {
      async provideDocumentLinks(document) {
        const text = document.getText();
        const parsedImports = parseImports(text);
        const resolved = await Promise.all(
          parsedImports.map(async (item) => ({
            source: item.source,
            line: item.line,
            target: await resolveImportTarget(document, item.source, item.standard, item.moduleName)
          }))
        );
        return importLinkRanges(text, resolved).map((link) => {
          const range = new vscode.Range(link.line, link.start, link.line, link.end);
          const documentLink = new vscode.DocumentLink(range, vscode.Uri.parse(link.target));
          documentLink.tooltip = link.target.startsWith("yanxu-stdlib:")
            ? "打开标准库模块"
            : "打开导入的模块";
          return documentLink;
        });
      }
    }),
    vscode.languages.registerCodeLensProvider("yanxu", {
      onDidChangeCodeLenses: lensesChanged.event,
      provideCodeLenses(document) {
        const filePath = document.uri.scheme === "file" ? document.uri.fsPath : "";
        return codeLensesFor(document.getText(), filePath, codeLensEnabled()).map((lens) => {
          const range = new vscode.Range(lens.line, 0, lens.line, 0);
          return new vscode.CodeLens(range, { title: lens.title, command: lens.command });
        });
      }
    }),
    vscode.languages.registerCodeActionsProvider(
      "yanxu",
      {
        provideCodeActions(document, _range, actionContext) {
          const migratable = actionContext.diagnostics.filter((diagnostic) => {
            const code =
              typeof diagnostic.code === "object" ? diagnostic.code.value : diagnostic.code;
            return /弃用|YXD\d+|YXM\d+|YXE402|yanxu 迁移/.test(
              `${code || ""} ${diagnostic.message}`
            );
          });
          if (!migratable.length || document.isUntitled) return [];
          const action = new vscode.CodeAction(
            "使用 yanxu 迁移自动修复",
            vscode.CodeActionKind.QuickFix
          );
          action.command = { command: "yanxu.migrateFile", title: "使用 yanxu 迁移自动修复" };
          action.diagnostics = migratable;
          action.isPreferred = true;
          return [action];
        }
      },
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
    )
  );
}
