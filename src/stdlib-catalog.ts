import * as path from "node:path";
import { romanize } from "./pinyin";
import { runProcess } from "./process-run";

export interface StdlibMember {
  name: string;
  signature: string;
  kind?: string;
  errors?: string[];
  parameters?: Array<{ name: string; type?: string }>;
}

export interface StdlibModule {
  name: string;
  description?: string;
  members: StdlibMember[];
}

export interface StdlibCatalogData {
  generatedAt?: string;
  coreVersion?: string;
  modules: StdlibModule[];
}

export interface StdlibVirtualLocation {
  uri: string;
  line: number;
  character: number;
  endCharacter: number;
}

export interface StdlibSymbolEntry {
  name: string;
  kind: "module" | "function" | "constant";
  detail: string;
  documentation: string;
  container?: string;
  parameters: Array<{ name: string; type?: string }>;
  filterText: string;
  location: StdlibVirtualLocation;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fallbackCatalog = require("../resources/standard-library.json") as StdlibCatalogData;

export function standardUri(moduleName: string): string {
  return `yanxu-stdlib:/${encodeURIComponent(moduleName)}.yx`;
}

export function parseSignatureParameters(signature: string): Array<{ name: string; type?: string }> {
  const match = signature.match(/[（(]([^）)]*)[）)]/);
  if (!match || !match[1].trim()) return [];
  return match[1]
    .split(/[，,]/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const colon = part.search(/[：:]/);
      if (colon < 0) return { name: part };
      return {
        name: part.slice(0, colon).trim(),
        type: part.slice(colon + 1).trim()
      };
    });
}

function renderStandardDocument(module: StdlibModule): {
  content: string;
  memberLines: Map<string, number>;
} {
  const lines: string[] = [
    `/// 言序标准库模块：标准:${module.name}`,
    ...(module.description ? [`/// ${module.description}`] : []),
    ""
  ];
  const memberLines = new Map<string, number>();
  for (const member of module.members) {
    if (member.errors && member.errors.length > 0) {
      lines.push(`/// 可能错误：${member.errors.join("、")}`);
    }
    const lineIndex = lines.length;
    memberLines.set(member.name, lineIndex);
    const sig = member.signature || member.name;
    lines.push(member.kind === "constant" ? `公 定 ${sig}；` : `公 法 ${sig}；`);
    lines.push("");
  }
  return { content: `${lines.join("\n")}\n`, memberLines };
}

export class StandardLibraryCatalog {
  private modules = new Map<string, StdlibModule>();
  private virtualContents = new Map<string, string>();
  private moduleSymbols: StdlibSymbolEntry[] = [];
  private memberSymbols = new Map<string, StdlibSymbolEntry[]>();
  private coreVersion = "";

  constructor(initial: StdlibCatalogData = fallbackCatalog) {
    this.load(initial);
  }

  get version(): string {
    return this.coreVersion;
  }

  load(catalog: StdlibCatalogData): void {
    this.modules.clear();
    this.virtualContents.clear();
    this.moduleSymbols = [];
    this.memberSymbols.clear();
    this.coreVersion = String(catalog.coreVersion || "");

    for (const mod of catalog.modules || []) {
      this.modules.set(mod.name, mod);
      const uri = standardUri(mod.name);
      const { content, memberLines } = renderStandardDocument(mod);
      this.virtualContents.set(uri, content);

      this.moduleSymbols.push({
        name: mod.name,
        kind: "module",
        detail: `标准:${mod.name}`,
        documentation: mod.description || `言序标准库“${mod.name}”模块。`,
        parameters: [],
        filterText: romanize(mod.name).filterText,
        location: { uri, line: 0, character: 0, endCharacter: mod.name.length }
      });

      const entries: StdlibSymbolEntry[] = mod.members.map((member) => {
        const line = memberLines.get(member.name) ?? 0;
        const params =
          member.parameters && member.parameters.length > 0
            ? member.parameters
            : parseSignatureParameters(member.signature);
        const docs = [
          member.signature ? `\`${member.signature}\`` : "",
          member.errors && member.errors.length > 0
            ? `可能错误：${member.errors.join("、")}`
            : ""
        ]
          .filter(Boolean)
          .join("\n\n");
        return {
          name: member.name,
          kind: member.kind === "constant" ? "constant" : "function",
          detail: member.signature || `${mod.name}.${member.name}`,
          documentation: docs || `标准:${mod.name} 成员。`,
          container: `标准:${mod.name}`,
          parameters: params,
          filterText: romanize(member.name).filterText,
          location: {
            uri,
            line,
            character: 0,
            endCharacter: member.name.length
          }
        };
      });
      this.memberSymbols.set(mod.name, entries);
    }
  }

  async refreshFromCli(executable: string): Promise<boolean> {
    const result = await runProcess(executable, ["标准库", "--json"], { timeout: 8000 });
    if (result.code !== 0 || !result.stdout.trim()) return false;
    try {
      const parsed = JSON.parse(result.stdout) as StdlibCatalogData;
      if (Array.isArray(parsed.modules) && parsed.modules.length > 0) {
        this.load(parsed);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  standardContent(uri: string): string {
    const direct = this.virtualContents.get(uri);
    if (direct !== undefined) return direct;
    const base = path.basename(decodeURIComponent(uri), ".yx");
    const mod = this.modules.get(base);
    if (!mod) return `/// 未找到标准库模块：${uri}\n`;
    return renderStandardDocument(mod).content;
  }

  standardModuleSymbols(): readonly StdlibSymbolEntry[] {
    return this.moduleSymbols;
  }

  membersForModule(moduleName: string): readonly StdlibSymbolEntry[] {
    return this.memberSymbols.get(moduleName) ?? [];
  }

  findMember(moduleName: string, memberName: string): StdlibSymbolEntry | undefined {
    return this.membersForModule(moduleName).find((entry) => entry.name === memberName);
  }

  findModule(moduleName: string): StdlibSymbolEntry | undefined {
    return this.moduleSymbols.find((entry) => entry.name === moduleName);
  }

  searchModules(query: string): StdlibSymbolEntry[] {
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return [...this.moduleSymbols];
    return this.moduleSymbols.filter(
      (entry) =>
        entry.name.toLowerCase().includes(needle) ||
        entry.filterText.toLowerCase().includes(needle)
    );
  }
}

export function defaultStandardLibrary(): StdlibCatalogData {
  return fallbackCatalog;
}
