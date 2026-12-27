import { pinyin } from "pinyin-pro";

export interface RomanizedLabel {
  full: string;
  initials: string;
  filterText: string;
}

const cache = new Map<string, RomanizedLabel>();

export function romanize(text: string): RomanizedLabel {
  const key = String(text || "");
  const cached = cache.get(key);
  if (cached) return cached;

  let full = "";
  let initials = "";
  if (/[\u3400-\u9fff]/.test(key)) {
    full = String(
      pinyin(key, { toneType: "none", separator: "", nonZh: "consecutive" }) || ""
    ).toLowerCase();
    initials = String(
      pinyin(key, {
        pattern: "first",
        toneType: "none",
        separator: "",
        nonZh: "consecutive"
      }) || ""
    ).toLowerCase();
  }

  const filterText = [...new Set([key, full, initials].filter(Boolean))].join(" ");
  const result: RomanizedLabel = { full, initials, filterText };
  cache.set(key, result);
  return result;
}
