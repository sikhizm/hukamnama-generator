import { publishedSgpcDate } from "./sgpcCalendar";
import { formatSgpcCalendarDate } from "./sgpcDate";
import { normalizeAuthor } from "./authors";

export interface LiveHukamnama {
  sourceDateISO: string;
  sourceTime: string;
  sourceName: string;
  isToday: boolean;
  checkedAt: string;
  dateText: string;
  original: string;
  translation: string;
  ang: string;
  matchedAuthor: string | null;
  metadataMatched: boolean;
  /** Explicit operator selection, never proof of today’s daily Hukamnama. */
  manualUrl?: string;
}

function normalizeGurbani(value: string): string {
  return value.normalize("NFC").replace(/[^\p{L}\p{N}]/gu, "");
}

/** Accept GurbaniNow metadata only when its Gregorian date, Ang and opening Gurbani agree with SGPC. */
export function matchGurbaniNowMetadata(payload: unknown, sgpc: Pick<LiveHukamnama, "sourceDateISO" | "ang" | "original">): string | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as {
    date?: { gregorian?: { year?: number; monthno?: number; date?: number } };
    hukamnamainfo?: { pageno?: number; writer?: { unicode?: string } };
    hukamnama?: Array<{ line?: { gurmukhi?: { unicode?: string } } }>;
  };
  const gregorian = root.date?.gregorian;
  const info = root.hukamnamainfo;
  const sourceDate = gregorian?.year && gregorian.monthno && gregorian.date
    ? `${gregorian.year}-${String(gregorian.monthno).padStart(2, "0")}-${String(gregorian.date).padStart(2, "0")}`
    : "";
  if (sourceDate !== sgpc.sourceDateISO || Number(info?.pageno) !== Number(sgpc.ang)) return null;

  const mangal = sgpc.original.match(/ੴ\s*ਸਤਿਗੁਰ\s*ਪ੍ਰਸਾਦਿ\s*॥/u);
  if (!mangal || !Array.isArray(root.hukamnama)) return null;
  const sourceOpening = normalizeGurbani(sgpc.original.slice((mangal.index ?? 0) + mangal[0].length)).slice(0, 36);
  const apiText = normalizeGurbani(root.hukamnama.map((item) => item.line?.gurmukhi?.unicode ?? "").join(" "));
  if (sourceOpening.length < 24 || !apiText.includes(sourceOpening)) return null;

  const author = info?.writer?.unicode?.trim();
  return normalizeAuthor(author) || null;
}

const PUNJABI_MONTHS: Record<string, string> = {
  "ਚੇਤ": "Chet", "ਵੈਸਾਖ": "Vaisakh", "ਜੇਠ": "Jeth", "ਹਾੜ": "Harh",
  "ਸਾਵਣ": "Sawan", "ਭਾਦੋਂ": "Bhadon", "ਅੱਸੂ": "Assu", "ਕੱਤਕ": "Katak",
  "ਮੱਘਰ": "Maghar", "ਪੋਹ": "Poh", "ਮਾਘ": "Magh", "ਫੱਗਣ": "Phagun",
};
const GURMUKHI_DIGITS: Record<string, string> = {
  "੦": "0", "੧": "1", "੨": "2", "੩": "3", "੪": "4", "੫": "5", "੬": "6", "੭": "7", "੮": "8", "੯": "9",
};
function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp|rsquo|lsquo|ldquo|rdquo|ndash|mdash);/gi, (entity, code: string) => {
    const named: Record<string, string> = {
      amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘",
      ldquo: "“", rdquo: "”", ndash: "–", mdash: "—",
    };
    const lower = code.toLowerCase();
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return named[lower] ?? entity;
  });
}

export function htmlToLines(html: string): string[] {
  return decodeEntities(html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<br\b[^>]*>/gi, "\n")
    .replace(/<\/(?:p|div|li|h[1-6]|tr|td|section|article|header|footer|blockquote|main)\s*>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function parseSgpcPage(html: string, todayISO: string, checkedAt = new Date().toISOString()): LiveHukamnama {
  const lines = htmlToLines(html);
  const stampIndex = lines.findIndex((line) => /\b\d{1,2}[-/]\d{1,2}[-/]\d{4}\s+\d{1,2}:\d{2}\s*(?:AM|PM)\b/i.test(line));
  if (stampIndex < 0) throw new Error("SGPC page did not contain its Hukamnama release timestamp.");
  const stamp = lines[stampIndex].match(/(\d{1,2})[-/](\d{1,2})[-/](\d{4})\s+(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
  if (!stamp) throw new Error("Could not read the SGPC release date and time.");
  const sourceDateISO = `${stamp[3]}-${stamp[2].padStart(2, "0")}-${stamp[1].padStart(2, "0")}`;

  const punjabiHeading = lines.findIndex((line) => line.includes("ਪੰਜਾਬੀ ਵਿਆਖਿਆ") || line.includes("ਪੰਜਾਬੀ ਅਨੁਵਾਦ"));
  const englishHeading = lines.findIndex((line, index) => index > punjabiHeading && /English Translation/i.test(line));
  if (punjabiHeading < 0 || englishHeading < 0) throw new Error("SGPC page did not contain both the Punjabi and English section markers.");

  const mangalIndex = lines.findIndex((line, index) => index > stampIndex && index < punjabiHeading && line.includes("ੴ"));
  const headingIndex = lines.findIndex((line, index) => index > stampIndex && index < punjabiHeading
    && /(?:ਮਹਲਾ|ਮਃ)\s*[੦-੯0-9]+/u.test(line));
  const verseIndex = lines.findIndex((line, index) => index > stampIndex && index < punjabiHeading
    && /[॥।]\s*[੦-੯0-9]+\s*[॥।]/u.test(line) && /[\u0A00-\u0A7F]/u.test(line));
  const starts = [mangalIndex, headingIndex, verseIndex].filter(index => index >= 0);
  const ikIndex = starts.length ? Math.min(...starts) : -1;
  if (ikIndex < 0) throw new Error("Could not locate marked Gurmukhi Hukamnama text on the SGPC page.");
  let start = ikIndex;
  const possibleTitle = lines[ikIndex - 1];
  if (ikIndex === mangalIndex && possibleTitle && !/Hukamnama Audio|Katha Audio|\d{1,2}[-/]\d{1,2}[-/]\d{4}/i.test(possibleTitle)) start -= 1;

  const angIndex = lines.findIndex((line, index) => index > ikIndex && index < punjabiHeading && /(?:ਅੰਗ|\bAng)\s*[:：]/i.test(line));
  const calendarIndex = lines.findIndex((line, index) => index > ikIndex && index < punjabiHeading
    && Object.keys(PUNJABI_MONTHS).some(month => line.includes(month)) && /ਸੰਮਤ|ਨਾਨਕਸ਼ਾਹੀ|ਨਾਨਕਸ਼ਾਹੀ/.test(line));
  const originalEnd = Math.min(...[angIndex, calendarIndex, punjabiHeading].filter((index) => index >= 0));
  const original = lines.slice(start, originalEnd).filter((line) => !/Hukamnama Audio|Katha Audio/i.test(line)).join(" ").trim();
  const translation = lines.slice(punjabiHeading + 1, englishHeading)
    .filter((line) => !/(?:ਅੰਗ|\bAng)\s*[:：]/i.test(line))
    .join(" ").trim();
  const angLine = angIndex >= 0 ? lines[angIndex] : "";
  const angRaw = angLine.match(/(?:ਅੰਗ|\bAng)\s*[:：]\s*([੦-੯0-9]+)/i)?.[1] ?? "";
  const ang = angRaw.replace(/[੦-੯]/g, (digit) => GURMUKHI_DIGITS[digit] ?? digit);
  const dateText = formatSgpcCalendarDate(lines.join(" "), sourceDateISO);

  if (!original || !translation || !ang) throw new Error("SGPC page is missing Gurbani, Punjabi translation, or Ang data.");
  return {
    sourceDateISO,
    sourceTime: stamp[4].replace(/\s+/g, " ").toUpperCase(),
    sourceName: "SGPC Sachkhand live page",
    isToday: sourceDateISO === todayISO,
    checkedAt,
    dateText: dateText || publishedSgpcDate(sourceDateISO) || sourceDateISO,
    original,
    translation,
    ang,
    matchedAuthor: null,
    metadataMatched: false,
  };
}

const GREGORIAN_PUNJABI_MONTHS: Record<string, string> = {
  "ਜਨਵਰੀ": "01", "ਫਰਵਰੀ": "02", "ਮਾਰਚ": "03", "ਅਪ੍ਰੈਲ": "04", "ਮਈ": "05", "ਜੂਨ": "06",
  "ਜੁਲਾਈ": "07", "ਅਗਸਤ": "08", "ਸਤੰਬਰ": "09", "ਅਕਤੂਬਰ": "10", "ਨਵੰਬਰ": "11", "ਦਸੰਬਰ": "12",
};

/** SGPC's public Daily Mukhwak page is an official fallback when hs.sgpc.net blocks server requests. */
export function parseSgpcDailyMukhwakPage(html: string, todayISO: string, checkedAt = new Date().toISOString()): LiveHukamnama {
  const lines = htmlToLines(html);
  const headingIndex = lines.findIndex((line) => line.includes("ਮੁੱਖਵਾਕ - ਸੱਚਖੰਡ ਸ੍ਰੀ ਹਰਿਮੰਦਰ ਸਾਹਿਬ"));
  if (headingIndex < 0) throw new Error("SGPC Daily Mukhwak page did not contain its daily Hukamnama heading.");
  const dateIndex = lines.findIndex((line, index) => index > headingIndex && /ਅੰਗ\s*[:：]/u.test(line)
    && /ਸੰਮਤ|ਨਾਨਕਸ਼ਾਹੀ|ਨਾਨਕਸ਼ਾਹੀ/u.test(line));
  if (dateIndex < 0) throw new Error("SGPC Daily Mukhwak page did not contain its date and Ang.");

  const dateLine = lines[dateIndex];
  const dateDigits = (value: string) => value.replace(/[੦-੯]/g, (digit) => GURMUKHI_DIGITS[digit] ?? digit);
  const gregorian = dateLine.match(new RegExp(`([੦-੯0-9]{1,2})\\s*(${Object.keys(GREGORIAN_PUNJABI_MONTHS).join("|")})[, ]+([੦-੯0-9]{4})`, "u"));
  const angRaw = dateLine.match(/ਅੰਗ\s*[:：]\s*([੦-੯0-9]+)/u)?.[1] ?? "";
  if (!gregorian || !angRaw) throw new Error("Could not read the Gregorian date or Ang from SGPC Daily Mukhwak.");
  const day = dateDigits(gregorian[1]).padStart(2, "0");
  const sourceDateISO = `${dateDigits(gregorian[3])}-${GREGORIAN_PUNJABI_MONTHS[gregorian[2]]}-${day}`;

  const title = lines[headingIndex + 1] ?? "";
  const mangal = lines.slice(headingIndex + 1, dateIndex).findIndex((line) => line.includes("ੴ"));
  if (mangal < 0 && !lines.slice(headingIndex + 1, dateIndex).some(line => /[॥।]\s*[੦-੯0-9]+\s*[॥।]/u.test(line))) throw new Error("Could not locate marked Gurbani in SGPC Daily Mukhwak.");
  const original = lines.slice(headingIndex + 1, dateIndex).join(" ").trim();
  const dateText = formatSgpcCalendarDate(dateLine, sourceDateISO) ?? publishedSgpcDate(sourceDateISO) ?? sourceDateISO;

  if (!title || !original) throw new Error("SGPC Daily Mukhwak page is missing the Hukamnama text.");
  return {
    sourceDateISO,
    sourceTime: "",
    sourceName: "SGPC Daily Mukhwak page",
    isToday: sourceDateISO === todayISO,
    checkedAt,
    dateText,
    original,
    translation: "",
    ang: dateDigits(angRaw),
    matchedAuthor: null,
    metadataMatched: false,
  };
}

export interface SikhizmFeedPost {
  title: string;
  link: string;
  publishedAt: string;
  localDateISO: string;
  content: string;
}

function xmlValue(xml: string, tag: string): string {
  const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = xml.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}\\s*>`, "i"));
  if (!match) return "";
  return match[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim();
}

export function parseSikhizmFeed(xml: string): SikhizmFeedPost[] {
  const items = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item\s*>/gi)];
  return items.map((item) => {
    const content = xmlValue(item[1], "content:encoded") || xmlValue(item[1], "description");
    const publishedAt = xmlValue(item[1], "pubDate");
    const date = new Date(publishedAt);
    const localDateISO = Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(date);
    return {
      title: decodeEntities(xmlValue(item[1], "title")),
      link: decodeEntities(xmlValue(item[1], "link")),
      publishedAt,
      localDateISO,
      content,
    };
  }).filter((post) => post.title && post.link && post.localDateISO);
}

export function findSikhizmPdfUrl(html: string, articleUrl: string): string | null {
  const candidates: Array<{ url: string; label: string; path: string }> = [];
  const add = (raw: string, label: string) => {
    const href = decodeEntities(raw.trim()).replace(/^["']|["']$/g, "");
    if (!href || /^(?:#|javascript:|mailto:|tel:)/i.test(href)) return;
    try {
      const url = new URL(href, articleUrl);
      if (url.protocol !== "https:" || (url.hostname !== "sikhizm.com" && url.hostname !== "www.sikhizm.com")) return;
      candidates.push({ url: url.toString(), label, path: url.pathname.toLowerCase() });
    } catch { /* Ignore malformed or external URLs. */ }
  };

  // Normal anchors (including nested button/icon markup) are the primary source.
  const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)];
  for (const anchor of anchors) {
    const attrs = anchor[1];
    const href = attrs.match(/\bhref\s*=\s*(["'])(.*?)\1/i)?.[2];
    const label = [htmlToLines(anchor[2]).join(" "), attrs.match(/\b(?:aria-label|title)\s*=\s*(["'])(.*?)\1/i)?.[2] ?? ""].join(" ");
    if (href) add(href, label);
  }

  // Download widgets and PDF embeds sometimes store their destination in data
  // attributes or iframe/object/embed elements rather than a normal anchor.
  for (const match of html.matchAll(/<(?:a|button|iframe|embed|object|source)\b([^>]*)>/gi)) {
    const attrs = match[1];
    const label = [attrs.match(/\b(?:aria-label|title)\s*=\s*(["'])(.*?)\1/i)?.[2] ?? "", attrs.match(/\bclass\s*=\s*(["'])(.*?)\1/i)?.[2] ?? ""].join(" ");
    for (const attribute of ["href", "data-href", "data-url", "data-download-url", "src", "data"]) {
      const value = [...attrs.matchAll(/([^\s=]+)\s*=\s*(["'])(.*?)\2/g)].find(item => item[1].toLowerCase() === attribute)?.[3];
      if (value) add(value, label);
    }
  }

  const unique = [...new Map(candidates.map(item => [item.url, item])).values()];
  const preferred = unique.find(candidate => /\/(?:download|downloads)\//.test(candidate.path)
    && /pdf|download|ਹੁਕਮਨਾਮ/i.test(candidate.label));
  const directPdf = unique.find(candidate => candidate.path.endsWith(".pdf"));
  const anyDownload = unique.find(candidate => /\/(?:download|downloads)\//.test(candidate.path));
  const embeddedPdf = unique.find(candidate => /pdf/i.test(candidate.label) && /\.pdf$/i.test(candidate.path));
  return preferred?.url ?? directPdf?.url ?? anyDownload?.url ?? embeddedPdf?.url ?? null;
}

/** Complete marked scripture can start directly with a verse, without a mangal. */
export function isCompleteGurbani(text: string): boolean {
  const ending = /[॥।]\s*[੦-੯0-9]+(?:\s*[॥।]\s*[੦-੯0-9]+)*\s*[॥।]\s*$/u;
  if (!ending.test(text) || !/[\u0A00-\u0A7F]/u.test(text) || /(?:[A-Za-z]|\p{Script=Devanagari})/u.test(text)) return false;
  if (text.includes("ੴ") && /ਸਤਿਗੁਰ\s*ਪ੍ਰਸਾਦਿ/u.test(text)) return true;
  // A Hukamnama can begin with ਸਲੋਕ rather than a mangal and end with
  // a single numbered stanza (e.g. ॥੩॥). Require a clear opening and
  // multiple consecutively numbered complete stanzas; do not accept
  // arbitrary Punjabi explanation text with a number at the end.
  const numbered = [...text.matchAll(/[॥।]\s*([੦-੯0-9]+)\s*[॥।]/gu)].map(match =>
    Number(match[1].replace(/[੦-੯]/gu, digit => GURMUKHI_DIGITS[digit] ?? digit)));
  const slokOpening = /^ਸਲੋਕੁ?\s*[॥।]/u.test(text.trim());
  const sequential = numbered.length >= 2 && numbered.every((value, index) => value === index + 1);
  if (slokOpening && sequential && !/[(),:!?=]/u.test(text)) return true;

  // Some complete Hukamnamas contain two numbered Salok verses followed by
  // a separately numbered Pauri. The Pauri may close at ॥੧੦॥, so the full
  // passage is intentionally not one continuous 1..N stanza sequence.
  // Keep this exception narrow: require the exact Salok → Pauri structure,
  // consecutive Salok markers beginning at 1, a numbered Pauri ending at 10,
  // and the same punctuation/character safeguards as other accepted blocks.
  const pauriIndex = text.indexOf("ਪਉੜੀ");
  if (slokOpening && pauriIndex > 0 && !/[(),:!?=]/u.test(text)) {
    const salokText = text.slice(0, pauriIndex);
    const pauriText = text.slice(pauriIndex + "ਪਉੜੀ".length);
    const salokNumbers = [...salokText.matchAll(/[॥।]\s*([੦-੯0-9]+)\s*[॥।]/gu)].map(match =>
      Number(match[1].replace(/[੦-੯]/gu, digit => GURMUKHI_DIGITS[digit] ?? digit)));
    const pauriNumbers = [...pauriText.matchAll(/[॥।]\s*([੦-੯0-9]+)\s*[॥।]/gu)].map(match =>
      Number(match[1].replace(/[੦-੯]/gu, digit => GURMUKHI_DIGITS[digit] ?? digit)));
    const completeSalokSection = salokNumbers.length >= 2
      && salokNumbers.every((value, index) => value === index + 1);
    const completePauriSection = pauriNumbers.length >= 1
      && pauriNumbers.at(-1) === 10
      && /[॥।]\s*(?:੧੦|10)\s*[॥।]\s*$/u.test(text);
    if (completeSalokSection && completePauriSection) return true;
  }
  // Other headerless passages retain the stricter double-numbered ending.
  return !/[(),:!?=]/u.test(text) && numbered.length >= 2
    && /[॥।]\s*[੦-੯0-9]+\s*[॥।]\s*[੦-੯0-9]+\s*[॥।]\s*$/u.test(text);
}

/** Read only explicitly marked Gurbani blocks, including nested shortcode markup. */
function sikhizmGurbaniBlocks(html: string): string[] {
  const clean = html.replace(/<!--[\s\S]*?-->|<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  const blocks: string[] = [];
  const openings = /<(p|div|blockquote)\b[^>]*\bclass\s*=\s*(["'])(.*?)\2[^>]*>/gi;
  for (const opening of clean.matchAll(openings)) {
    if (!opening[3].split(/\s+/).some(name => /^(?:Bani|su-box-content|gurbani-text)$/i.test(name))) continue;
    const start = (opening.index ?? 0) + opening[0].length;
    const tags = new RegExp(`<\\/?${opening[1]}\\b[^>]*>`, "gi");
    tags.lastIndex = start;
    let depth = 1, tag: RegExpExecArray | null;
    while ((tag = tags.exec(clean))) {
      if (tag[0].startsWith("</")) depth -= 1;
      else if (!tag[0].endsWith("/>")) depth += 1;
      if (depth === 0) { blocks.push(clean.slice(start, tag.index)); break; }
    }
  }
  return blocks;
}

/** Remove Latin SEO labels while retaining Punjabi parenthetical explanations. */
export function cleanPunjabiTranslation(value: string): string {
  let text = value.replace(/\([^()]*[A-Za-z][^()]*\)|\[[^\[\]]*[A-Za-z][^\[\]]*\]/gu,
    part => /[\u0A00-\u0A7F]/u.test(part) ? part : " ");
  const firstPunjabi = text.search(/[\u0A00-\u0A7F]/u);
  if (firstPunjabi < 0) return "";
  const prefix = text.slice(0, firstPunjabi);
  if (/[A-Za-z]/u.test(prefix)) text = text.slice(firstPunjabi);
  return text.replace(/\s+/g, " ").trim();
}

/** Read explicit scripture metadata, accepting the site's Ang/Page label variants.
 * Conflicting labels or invalid page numbers stay unresolved rather than guessing.
 */
export function readSikhizmAng(html: string): string | null {
  const label = /^(?:SGGS\s*)?(?:Ang(?:\s*\/\s*Page)?|Page|ਅੰਗ|ਪੰਨਾ)\s*[:：]?$/iu;
  const number = (value: string): string | null => {
    const normalized = value.replace(/[੦-੯]/gu, digit => GURMUKHI_DIGITS[digit]);
    if (!/^\d{1,4}$/u.test(normalized.trim())) return null;
    const ang = Number(normalized.trim());
    return ang >= 1 && ang <= 1430 ? String(ang) : null;
  };
  const values: Array<string | null> = [];
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)];
    if (cells.length === 2 && label.test(htmlToLines(cells[0][1]).join(" "))) values.push(number(htmlToLines(cells[1][1]).join(" ")));
  }
  // Sikhizm's Source row can link "Sri Guru Granth Sahib Page" and place
  // the Ang immediately after that link (e.g. "Source | ... Page 706").
  // Read only the labelled table cell, not SEO text or sidebar matches.
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)) {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)];
    if (cells.length !== 2 || !/^Source$/iu.test(htmlToLines(cells[0][1]).join(" "))) continue;
    const source = htmlToLines(cells[1][1]).join(" ");
    const page = source.match(/(?:Sri\s+Guru\s+Granth\s+Sahib\s+)?(?:Page|Ang)\s*[:：]?\s*([੦-੯0-9]{1,4})\b/iu);
    if (page) values.push(number(page[1]));
  }
  // Also support explicit standalone metadata in older article markup.
  if (!values.length) {
    const lines = htmlToLines(html);
    for (let index = 0; index < lines.length; index++) {
      if (label.test(lines[index])) values.push(number(lines[index + 1] ?? ""));
      else {
        const inline = lines[index].match(/^((?:SGGS\s*)?(?:Ang(?:\s*\/\s*Page)?|Page|ਅੰਗ|ਪੰਨਾ))\s*[:：]\s*([੦-੯0-9]+)\s*$/iu);
        if (inline) values.push(number(inline[2]));
      }
    }
  }
  return values.length && values.every(value => value !== null && value === values[0]) ? values[0] : null;
}

/** Return Sikhizm's Punjabi explanation only when Ang and Gurbani opening agree. */
export function parseSikhizmPunjabiTranslation(html: string, expectedOriginal: string, expectedAng: string): string | null {
  const lines = htmlToLines(html);
  if (readSikhizmAng(html) !== expectedAng) return null;

  const mangal = expectedOriginal.match(/ੴ\s*ਸਤਿਗੁਰ\s*ਪ੍ਰਸਾਦਿ\s*॥/u);
  const sourceOpening = normalizeGurbani(expectedOriginal.slice(mangal ? (mangal.index ?? 0) + mangal[0].length : 0)).slice(0, 36);
  const articleText = normalizeGurbani(lines.join(" "));
  if (sourceOpening.length < 24 || !articleText.includes(sourceOpening)) return null;

  const headings = [...html.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)];
  const heading = headings.filter(item => /^(?:\d+\.\s*)?(?:Punjabi Translation|Translation in Punjabi|(?:Hukamnama )?(?:Meaning|Translation) in (?:Gurmukhi|Punjabi)(?:\s*\(\s*(?:Gurmukhi|Punjabi)\s*\))?)(?: by Prof\.? Sahib Singh Ji)?$/i.test(htmlToLines(item[2]).join(" "))).at(-1);
  if (!heading) return null;
  const start = (heading.index ?? 0) + heading[0].length;
  const nextHeading = headings.find(item => (item.index ?? 0) >= start)?.index ?? html.length;
  const section = html.slice(start, nextHeading);
  const translationLines: string[] = [];
  for (const line of htmlToLines(section)) {
    if (/^(?:ਸ਼ਬਦ ਦਾ ਭਾਵ:|ਸ਼ਬਦ ਦਾ ਭਾਵ:|Tags:|Previous Post|Related Entries|\d+\. )/u.test(line)) break;
    if (/^ਅਰਥ\s*[:：]?$/u.test(line)) continue;
    if (/[\u0A00-\u0A7F]/u.test(line)) translationLines.push(cleanPunjabiTranslation(line));
  }
  const translation = translationLines.join(" ").trim();
  return translation || null;
}

/** Extract scripture and metadata without making a daily-date claim. */
export function parseSikhizmArticleContent(html: string): Pick<LiveHukamnama, "original" | "translation" | "ang" | "matchedAuthor" | "metadataMatched"> {
  const candidates = sikhizmGurbaniBlocks(html).map(block => htmlToLines(block).join(" ").trim());
  const original = candidates.find(text => isCompleteGurbani(text)) ?? "";
  if (!original) {
    throw new Error("Could not locate the complete Gurmukhi Hukamnama in this Sikhizm post.");
  }

  const ang = readSikhizmAng(html);
  if (!ang) throw new Error("Could not locate the Ang in this Sikhizm post.");

  // Read only the labelled Creator cell of this article.
  const creatorRows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)];
  const creators = creatorRows.flatMap(row => {
    const cells = [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)];
    return cells.length === 2 && /^(?:Creator|Author|ਬਾਣੀਕਾਰ)$/iu.test(htmlToLines(cells[0][1]).join(" "))
      ? [normalizeAuthor(htmlToLines(cells[1][1]).join(" "))] : [];
  }).filter(Boolean);
  const matchedAuthor = new Set(creators).size === 1 ? creators[0] : null;

  const translation = parseSikhizmPunjabiTranslation(html, original, ang) ?? "";
  return { original, translation, ang, matchedAuthor, metadataMatched: Boolean(matchedAuthor) };
}


/** Extract the complete marked Gurbani and Punjabi translation for an operator-selected URL.
 * This is intentionally permissive: manual imports are editable source material, not
 * proof of a verified daily Hukamnama. Do not apply isCompleteGurbani or daily-source
 * acceptance rules here; those remain in parseSikhizmArticleContent/parseSikhizmLiveArticle.
 */
export function parseSikhizmManualArticleContent(html: string): Pick<LiveHukamnama, "original" | "translation" | "ang" | "matchedAuthor" | "metadataMatched"> {
  const markedBlocks = sikhizmGurbaniBlocks(html)
    .map(block => htmlToLines(block).join(" ").trim())
    .filter(text => /[\\u0A00-\\u0A7F]/u.test(text) && /[॥।]/u.test(text));
  let original = markedBlocks.sort((a, b) => b.length - a.length)[0] ?? "";

  // Older Sikhizm layouts may not use one of the recognised Gurbani block classes.
  // In that case, read the Punjabi passage following the explicit Hukamnama heading,
  // stopping at the next article section heading.
  if (!original) {
    const heading = /Hukamnama\\s+Darbar\\s+Sahib,\\s*Amritsar/i.exec(html);
    if (heading) {
      const start = (heading.index ?? 0) + heading[0].length;
      const nextHeading = /<h[1-6]\\b[^>]*>/i.exec(html.slice(start));
      const section = html.slice(start, nextHeading ? start + (nextHeading.index ?? 0) : html.length);
      original = htmlToLines(section)
        .filter(line => /[\\u0A00-\\u0A7F]/u.test(line) && /[॥।]/u.test(line))
        .join(" ")
        .trim();
    }
  }
  if (!original) {
    throw new Error("Could not locate the Gurbani text block in this Sikhizm post. No new text was applied.");
  }

  // Manual imports retain the complete Punjabi translation section without
  // requiring Ang metadata or matching the passage against the article text.
  const headings = [...html.matchAll(/<h([1-6])\\b[^>]*>([\\s\\S]*?)<\\/h\\1\\s*>/gi)];
  const translationHeading = headings.find(item =>
    /^(?:\\d+\\.\\s*)?(?:Punjabi Translation|Translation in Punjabi|(?:Hukamnama )?(?:Meaning|Translation) in (?:Gurmukhi|Punjabi)(?:\\s*\\(\\s*(?:Gurmukhi|Punjabi)\\s*\\))?)(?: by Prof\\.? Sahib Singh Ji)?$/i
      .test(htmlToLines(item[2]).join(" ")));
  let translation = "";
  if (translationHeading) {
    const start = (translationHeading.index ?? 0) + translationHeading[0].length;
    const nextHeading = headings.find(item => (item.index ?? 0) >= start)?.index ?? html.length;
    const section = html.slice(start, nextHeading);
    translation = htmlToLines(section)
      .filter(line => /[\\u0A00-\\u0A7F]/u.test(line))
      .filter(line => !/^(?:Tags:|Previous Post|Related Entries|Short Video\\s*\\/\\s*Reel|\\d+\\.\\s*)/iu.test(line))
      .join(" ")
      .trim();
  }

  const ang = readSikhizmAng(html) ?? "";
  const creatorRows = [...html.matchAll(/<tr\\b[^>]*>([\\s\\S]*?)<\\/tr\\s*>/gi)];
  const creators = creatorRows.flatMap(row => {
    const cells = [...row[1].matchAll(/<t[dh]\\b[^>]*>([\\s\\S]*?)<\\/t[dh]\\s*>/gi)];
    return cells.length === 2 && /^(?:Creator|Author|ਬਾਣੀਕਾਰ)$/iu.test(htmlToLines(cells[0][1]).join(" "))
      ? [normalizeAuthor(htmlToLines(cells[1][1]).join(" "))] : [];
  }).filter(Boolean);
  const matchedAuthor = new Set(creators).size === 1 ? creators[0] : null;

  return { original, translation, ang, matchedAuthor, metadataMatched: Boolean(matchedAuthor) };
}

/** Read the first-priority, explicitly dated Sikhizm article. */
export function parseSikhizmLiveArticle(
  html: string,
  post: Pick<SikhizmFeedPost, "publishedAt" | "localDateISO">,
  todayISO: string,
  checkedAt = new Date().toISOString(),
): LiveHukamnama {
  const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]);
  const publishedTag = metaTags.find((tag) => /property\s*=\s*(["'])article:published_time\1/i.test(tag));
  const publishedAt = publishedTag?.match(/content\s*=\s*(["'])(.*?)\1/i)?.[2] ?? post.publishedAt;
  const publishedDate = new Date(publishedAt);
  const articleDateISO = Number.isNaN(publishedDate.getTime()) ? "" : new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(publishedDate);
  if (!articleDateISO || articleDateISO !== post.localDateISO || articleDateISO !== todayISO) {
    throw new Error("The Sikhizm Hukamnama post is not confirmed for today.");
  }

  const content = parseSikhizmArticleContent(html);
  const weekday = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", weekday: "long" }).format(publishedDate);
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", month: "long" }).format(publishedDate);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", day: "numeric" }).format(publishedDate);
  const year = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric" }).format(publishedDate);
  return {
    sourceDateISO: articleDateISO,
    sourceTime: "",
    sourceName: "Sikhizm same-day Hukamnama post",
    isToday: true,
    checkedAt,
    // The annual SGPC calendar remains available locally when its daily page is blocked.
    // Only dates covered by the verified published year receive a Nanakshahi date.
    dateText: publishedSgpcDate(articleDateISO) ?? `${Number(day)}-${month}-${year} | ${weekday}`,
    ...content,
  };
}
