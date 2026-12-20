// Minimal .xlsx writer: builds an Excel workbook in the browser with no libraries and no network.
// An .xlsx file is a ZIP of XML parts; this writes the few parts Excel needs.
//
// buildXlsx(sheets) -> Promise<Uint8Array>
//   sheet:  { name, rows, freezeHeader?, filter?, widths? }
//   rows:   array of rows; a row is an array of cells; row 0 is drawn as the header unless header:false
//   cell:   null / "" (blank) | string | number | { date: "YYYY-MM-DD" } | { money: number }
//           | { text, style: "title" | "muted" | "header" }
// Text is always stored as a string cell, so values such as "=1+1" are never run as formulas.

const xlsxStyles = { header: 1, date: 2, money: 3, title: 4, muted: 5 };
const xlsxMimeType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const xlsxMaxCellText = 32000;

// ---- bytes
function xlsxUtf8(text) {
  if (typeof TextEncoder === "function") return new TextEncoder().encode(text);
  const bytes = [];
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 63));
    else if (code < 0x10000) bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
    else bytes.push(0xf0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
  return Uint8Array.from(bytes);
}

let xlsxCrcTable = null;
function xlsxCrc32(bytes) {
  if (!xlsxCrcTable) {
    xlsxCrcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let value = n;
      for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
      xlsxCrcTable[n] = value >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) crc = xlsxCrcTable[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Raw deflate through the browser's CompressionStream when it exists; otherwise files are stored.
async function xlsxDeflate(bytes) {
  if (typeof CompressionStream !== "function" || typeof Blob !== "function" || typeof Response !== "function") return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (error) {
    return null;
  }
}

async function xlsxZip(files, compress) {
  const parts = [];
  const directory = [];
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;

  for (const file of files) {
    const name = xlsxUtf8(file.name);
    const crc = xlsxCrc32(file.data);
    let data = file.data;
    let method = 0;
    if (compress) {
      const packed = await xlsxDeflate(file.data);
      if (packed && packed.length < data.length) { data = packed; method = 8; }
    }

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, method, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, data);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, method, true);
    entry.setUint16(12, dosTime, true);
    entry.setUint16(14, dosDate, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    directory.push(new Uint8Array(entry.buffer), name);

    offset += 30 + name.length + data.length;
  }

  const directorySize = directory.reduce((total, part) => total + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, directorySize, true);
  end.setUint32(16, offset, true);

  const all = [...parts, ...directory, new Uint8Array(end.buffer)];
  const result = new Uint8Array(all.reduce((total, part) => total + part.length, 0));
  let position = 0;
  for (const part of all) { result.set(part, position); position += part.length; }
  return result;
}

// ---- XML
function xlsxEscape(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function xlsxColumnName(index) {
  let name = "";
  for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) name = String.fromCharCode(65 + ((number - 1) % 26)) + name;
  return name;
}

// "2026-11-29" -> Excel serial day number (1900 date system)
function xlsxDateSerial(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate));
  if (!match) return null;
  const serial = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86400000 + 25569;
  return Number.isFinite(serial) ? serial : null;
}

function xlsxCell(reference, cell, isHeader) {
  if (cell === null || cell === undefined || cell === "") return "";
  const text = (value, style) => {
    const clipped = String(value).slice(0, xlsxMaxCellText);
    return `<c r="${reference}"${style ? ` s="${style}"` : ""} t="inlineStr"><is><t xml:space="preserve">${xlsxEscape(clipped)}</t></is></c>`;
  };
  const number = (value, style) => `<c r="${reference}"${style ? ` s="${style}"` : ""}><v>${value}</v></c>`;

  if (typeof cell === "number") return Number.isFinite(cell) ? number(cell, 0) : "";
  if (typeof cell === "string") return text(cell, isHeader ? xlsxStyles.header : 0);
  if (cell.date !== undefined) {
    const serial = xlsxDateSerial(cell.date);
    return serial === null ? text(cell.date, 0) : number(serial, xlsxStyles.date);
  }
  if (cell.money !== undefined) return Number.isFinite(cell.money) ? number(cell.money, xlsxStyles.money) : "";
  if (cell.text !== undefined) return text(cell.text, xlsxStyles[cell.style] || 0);
  return "";
}

function xlsxCellLength(cell) {
  if (cell === null || cell === undefined) return 0;
  if (typeof cell === "number") return String(cell).length;
  if (typeof cell === "string") return cell.length;
  if (cell.date !== undefined) return 10;
  if (cell.money !== undefined) return 12;
  if (cell.text !== undefined) return String(cell.text).length;
  return 0;
}

const xlsxMaxRows = 1048576; // an Excel sheet can not hold more

function xlsxSheetXml(sheet) {
  const rows = sheet.rows;
  if (rows.length > xlsxMaxRows) throw new Error(`A sheet can hold ${xlsxMaxRows} rows; "${sheet.name}" has ${rows.length}.`);
  // not Math.max(...rows.map(...)): spreading a couple of hundred thousand rows overflows the call stack
  const columnCount = rows.reduce((most, row) => Math.max(most, row.length), 1);
  const widths = sheet.widths || Array.from({ length: columnCount }, (_, column) => {
    const longest = Math.max(...rows.slice(0, 500).map((row) => xlsxCellLength(row[column])), 4);
    return Math.min(Math.max(longest + 3, 9), 48);
  });
  const lastReference = `${xlsxColumnName(columnCount - 1)}${Math.max(rows.length, 1)}`;
  const freeze = sheet.freezeHeader !== false;

  const sheetData = rows.map((row, rowIndex) => {
    const cells = row.map((cell, column) => xlsxCell(`${xlsxColumnName(column)}${rowIndex + 1}`, cell, sheet.header !== false && rowIndex === 0)).join("");
    return `<row r="${rowIndex + 1}"${sheet.header !== false && rowIndex === 0 ? ' ht="22" customHeight="1"' : ""}>${cells}</row>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastReference}"/><sheetViews><sheetView workbookViewId="0"${freeze ? "" : ""}>${freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft"/>' : ""}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("")}</cols><sheetData>${sheetData}</sheetData>${sheet.filter !== false && rows.length ? `<autoFilter ref="A1:${lastReference}"/>` : ""}</worksheet>`;
}

const xlsxStylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy\\-mm\\-dd"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF6B7280"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1F2937"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Excel sheet names: max 31 characters, none of  [ ] : * ? / \  and unique (case-insensitive).
function xlsxSheetName(name, used) {
  let base = String(name).replace(/[\[\]:*?\/\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let candidate = base;
  for (let counter = 2; used.has(candidate.toLowerCase()); counter += 1) {
    const suffix = ` ${counter}`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

async function buildXlsx(sheets, { compress = true } = {}) {
  if (!sheets.length) throw new Error("A workbook needs at least one sheet.");
  const used = new Set();
  const names = sheets.map((sheet) => xlsxSheetName(sheet.name, used));
  const xml = (text) => xlsxUtf8(text);
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const relationshipsNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

  const files = [
    { name: "[Content_Types].xml", data: xml(`${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`) },
    { name: "_rels/.rels", data: xml(`${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${relationshipsNamespace}/officeDocument" Target="xl/workbook.xml"/></Relationships>`) },
    { name: "xl/workbook.xml", data: xml(`${header}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${relationshipsNamespace}"><bookViews><workbookView/></bookViews><sheets>${names.map((name, index) => `<sheet name="${xlsxEscape(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets></workbook>`) },
    { name: "xl/_rels/workbook.xml.rels", data: xml(`${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${relationshipsNamespace}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${relationshipsNamespace}/styles" Target="styles.xml"/></Relationships>`) },
    { name: "xl/styles.xml", data: xml(xlsxStylesXml) },
    ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: xml(xlsxSheetXml(sheet)) })),
  ];
  return xlsxZip(files, compress);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { buildXlsx, xlsxCrc32, xlsxDateSerial, xlsxColumnName, xlsxSheetName, xlsxEscape, xlsxMimeType };
}
