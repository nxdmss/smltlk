export type ImportSheet = { name: string; rows: string[][]; merges: string[]; fills?: Map<string,string> };

// Only read workbook metadata, solid fills, shared strings and the referenced worksheets.
// Never extract files, load links or evaluate formulas.
const mb = 1024 * 1024;
const invalid = "Не удалось прочитать XLSX. Скачайте таблицу заново в формате Microsoft Excel (.xlsx).";
const large = "Таблица слишком большая. Оставьте только листы с графиком и повторите загрузку.";
const locked = "Снимите защиту паролем с файла Excel и загрузите его ещё раз.";
const utf8 = new TextDecoder("utf-8", { fatal: true });

function check(ok: unknown, message = invalid): asserts ok {
  if (!ok) throw new Error(message);
}

// Raw deflate has no checksum. Verify ZIP's own CRC before using cell values.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});
function crc32(data: Uint8Array) {
  let crc = -1;
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return ~crc >>> 0;
}

async function inflate(data: Uint8Array<ArrayBuffer>, size: number) {
  let decoder: DecompressionStream;
  try {
    decoder = new DecompressionStream("deflate-raw");
  } catch {
    throw new Error("Для чтения XLSX откройте сайт в обновлённом браузере.");
  }
  const reader = new Blob([data]).stream().pipeThrough(decoder).getReader();
  const output = new Uint8Array(size);
  let pos = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      check(pos + value.length <= size);
      output.set(value, pos);
      pos += value.length;
    }
    check(pos === size);
    return output;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// Standard ZIP central directory. Google exports use a data descriptor, so
// the compressed lengths in the local headers may be zero.
function archive(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const u16 = (p: number) => view.getUint16(p, true);
  const u32 = (p: number) => view.getUint32(p, true);
  const length = bytes.byteLength;
  check(length <= 8 * mb, "Размер файла XLSX не должен превышать 8 МБ.");
  check(length >= 22);
  check(u32(0) !== 0xe011cfd0, locked);
  check(u32(0) === 0x04034b50);
  let end = length - 22;
  while (end >= Math.max(0, length - 65557) && u32(end) !== 0x06054b50) end--;
  check(end >= 0 && u32(end) === 0x06054b50 && end + 22 + u16(end+20) === length);
  const count = u16(end+10);
  const directory = u32(end+16);
  check(!u32(end+4) && count === u16(end+8) && directory + u32(end+12) === end);
  check(count <= 512, large);
  const entries = new Map<string, number>();
  let offset = directory;
  for (let i=0; i<count; i++) {
    check(offset + 46 <= end && u32(offset) === 0x02014b50);
    check(!(u16(offset+8) & 1), locked);
    const n = u16(offset+28);
    const name = utf8.decode(new Uint8Array(bytes, offset+46, n));
    check(!entries.has(name));
    entries.set(name, offset);
    offset += 46 + n + u16(offset+30) + u16(offset+32);
  }
  check(offset === end);

  let remaining = 20 * mb, remainingTags = 500_000;
  async function xml(path: string) {
    const p = entries.get(path);
    check(p !== undefined);
    const method = u16(p+10), length = u32(p+20), size = u32(p+24), header = u32(p+42);
    check(header + 30 <= directory && u32(header) === 0x04034b50 && u16(header+8) === method);
    check(!(u16(header+6) & 1), locked);
    check(utf8.decode(new Uint8Array(bytes, header+30, u16(header+26))) === path);
    const start = header + 30 + u16(header+26) + u16(header+28);
    check(start + length <= directory && (method === 8 || (method === 0 && length === size)));
    remaining -= size;
    check(size <= 10 * mb && remaining >= 0, large);
    const data = new Uint8Array(bytes, start, length);
    const decoded = method === 8 ? await inflate(data, size) : data;
    check(crc32(decoded) === u32(p+16));
    const text = utf8.decode(decoded);
    check(!/<!DOCTYPE|<!ENTITY/i.test(text));
    // Bound the DOM allocation before parsing a densely packed XML part.
    for (let i=0; i<text.length; i++) {
      if (text[i] === "<" && text[i+1] !== "/") check(--remainingTags >= 0, large);
    }
    const doc = new DOMParser().parseFromString(text, "application/xml");
    check(!doc.getElementsByTagNameNS("*", "parsererror").length);
    return doc;
  }
  return { xml, has: (name: string) => entries.has(name) };
}

const elements = (node: Document | Element, tag: string) => node.querySelectorAll(tag);
const richText = (node: Element) => Array.from(elements(node, "t"), t => t.textContent).join("");

// A cell stores an index into cellXfs, not a fill ID. Only trust explicit
// solid RGB colours. A font, gradient or theme index does not identify staff.
function styleFills(doc:Document) {
  const fills=Array.from(elements(doc,"fills > fill"),fill=>{
    const fg=fill.querySelector('patternFill[patternType="solid"] > fgColor');
    const rgb=fg?.getAttribute("rgb") ?? "";
    if (!/^(?:[0-9a-f]{2})?[0-9a-f]{6}$/i.test(rgb) || Number(fg?.getAttribute("tint"))) return;
    return "#"+rgb.slice(-6).toUpperCase();
  });
  return Array.from(elements(doc,"cellXfs > xf"),style=>{
    const index=style.getAttribute("fillId");
    if (index && /^\d+$/.test(index) && style.getAttribute("applyFill")!=="0") return fills[Number(index)];
  });
}

export async function readXlsx(bytes: ArrayBuffer): Promise<ImportSheet[]> {
  try {
    const { xml, has } = archive(bytes);
    const workbook = await xml("xl/workbook.xml");
    const epoch = elements(workbook, "workbookPr")[0]?.getAttribute("date1904");
    check(!epoch || epoch === "0" || epoch === "false", "Сохраните файл с системой дат Excel 1900.");
    const sheets = elements(workbook, "sheet");
    check(sheets.length);
    check(sheets.length <= 32, large);
    const rels = new Map<string, string>();
    for (const rel of elements(await xml("xl/_rels/workbook.xml.rels"), "Relationship")) {
      const target = rel.getAttribute("Target") || "";
      if (/^(?:\/xl\/)?worksheets\/[\w.-]+\.xml$/.test(target) && rel.getAttribute("TargetMode") !== "External")
        rels.set(rel.getAttribute("Id")!, target.startsWith("/") ? target.slice(1) : "xl/"+target);
    }
    const styles=has("xl/styles.xml") ? styleFills(await xml("xl/styles.xml")) : [];
    const pool = "xl/sharedStrings.xml";
    const strings = has(pool) ? Array.from(elements(await xml(pool), "si"), richText) : [];
    const result: ImportSheet[] = [];
    let remainingCells = 150_000, remainingSlots = 1_000_000, remainingText = 8 * mb;
    for (const sheet of sheets) {
      const name = sheet.getAttribute("name");
      const target = rels.get(sheet.getAttribute("r:id") || "");
      check(name && target);
      const doc = await xml(target);
      const data = elements(doc, "sheetData")[0];
      check(data);
      const rows: string[][] = [];
      const fills = new Map<string,string>();
      const cells = elements(data, "c");
      remainingCells -= cells.length;
      check(remainingCells >= 0, large);
      const seen = new Set<string>();
      for (const cell of cells) {
        const address = /^([A-Z]+)([1-9]\d*)$/.exec(cell.getAttribute("r") || "");
        check(address && !seen.has(address[0]));
        seen.add(address[0]);
        const r = Number(address[2]);
        let c = 0;
        for (const ch of address[1]) c = c*26 + ch.charCodeAt(0)-64;
        check(r <= 20000 && c <= 128, large);
        const type = cell.getAttribute("t");
        let value = cell.querySelector("v")?.textContent ?? "";
        if (type === "s") {
          check(/^\d+$/.test(value) && Number(value) < strings.length);
          value = strings[Number(value)];
        } else if (type === "inlineStr") value = richText(cell);
        else if (!value && cell.querySelector("f")) value = "#Нет значения формулы";
        remainingText -= value.length;
        check(remainingText >= 0, large);
        while (rows.length < r) rows.push([]);
        const row = rows[r-1];
        remainingSlots -= Math.max(0, c - row.length);
        check(remainingSlots >= 0, large);
        while (row.length < c) row.push("");
        row[c-1] = value;
        const style=cell.getAttribute("s");
        const fill=style && /^\d+$/.test(style) && styles[Number(style)];
        if (value && fill) fills.set(address[0],fill);
      }
      const merges = Array.from(elements(doc, "mergeCell"), cell => cell.getAttribute("ref") || "");
      check(merges.length <= 10000, large);
      check(merges.every(ref => /^[A-Z]{1,3}[1-9]\d{0,6}:[A-Z]{1,3}[1-9]\d{0,6}$/.test(ref)));
      result.push({ name, rows, merges, ...(fills.size ? {fills} : {}) });
    }
    return result;
  } catch (error) {
    if (error instanceof Error && error.constructor === Error) throw error;
    throw new Error(invalid);
  }
}
