export interface ImportLinkInput {
  source: string;
  line: number;
  target: string;
}

export interface ImportLinkRange {
  line: number;
  start: number;
  end: number;
  target: string;
}

export interface ParsedImport {
  source: string;
  line: number;
  standard: boolean;
  moduleName: string;
}

const IMPORT_PATTERN = /^\s*(?:公\s+)?引\s*[「“"]([^」”"]+)[」”"]/;

export function parseImports(text: string): ParsedImport[] {
  const imports: ParsedImport[] = [];
  const lines = String(text || "").split(/\r?\n/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    if (/^\s*(?:\/\/|#)/.test(line)) continue;
    const match = line.match(IMPORT_PATTERN);
    if (!match) continue;
    const source = match[1].trim();
    if (!source) continue;
    const standardMatch = source.match(/^标准\s*[:：]\s*(.+)$/);
    imports.push({
      source,
      line: lineIndex,
      standard: Boolean(standardMatch),
      moduleName: standardMatch ? standardMatch[1].trim() : ""
    });
  }
  return imports;
}

export function importLinkRanges(
  text: string,
  imports: readonly ImportLinkInput[] | undefined
): ImportLinkRange[] {
  const lines = String(text || "").split(/\r?\n/);
  const links: ImportLinkRange[] = [];
  for (const item of imports || []) {
    if (!item?.source || !item.target || !Number.isInteger(item.line)) continue;
    const line = lines[item.line];
    if (line == null) continue;
    const wrappers = [`「${item.source}」`, `“${item.source}”`, `"${item.source}"`];
    let found = -1;
    for (const wrapper of wrappers) {
      found = line.indexOf(wrapper);
      if (found >= 0) break;
    }
    if (found < 0) continue;
    links.push({
      line: item.line,
      start: found + 1,
      end: found + 1 + item.source.length,
      target: item.target
    });
  }
  return links;
}
