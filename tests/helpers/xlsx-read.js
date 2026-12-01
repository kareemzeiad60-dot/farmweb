// Tiny .xlsx reader for tests: unzips (stored or deflated) and turns sheet XML into rows.
const zlib = require("node:zlib");
const { JSDOM } = require("jsdom");
const { xlsxCrc32 } = require("../../src/services/xlsx.js");

function readZip(input) {
  const bytes = Buffer.from(input);
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end -= 1;
  if (end < 0) throw new Error("not a zip file");
  const count = bytes.readUInt16LE(end + 10);
  let position = bytes.readUInt32LE(end + 16);
  const files = {};
  for (let index = 0; index < count; index += 1) {
    if (bytes.readUInt32LE(position) !== 0x02014b50) throw new Error("bad central directory");
    const method = bytes.readUInt16LE(position + 10);
    const crc = bytes.readUInt32LE(position + 16);
    const compressedSize = bytes.readUInt32LE(position + 20);
    const uncompressedSize = bytes.readUInt32LE(position + 24);
    const nameLength = bytes.readUInt16LE(position + 28);
    const extraLength = bytes.readUInt16LE(position + 30);
    const commentLength = bytes.readUInt16LE(position + 32);
    const localOffset = bytes.readUInt32LE(position + 42);
    const name = bytes.toString("utf8", position + 46, position + 46 + nameLength);
    const dataStart = localOffset + 30 + bytes.readUInt16LE(localOffset + 26) + bytes.readUInt16LE(localOffset + 28);
    const raw = bytes.subarray(dataStart, dataStart + compressedSize);
    const data = method === 0 ? raw : zlib.inflateRawSync(raw);
    if (data.length !== uncompressedSize) throw new Error(`${name}: wrong size`);
    if (xlsxCrc32(data) !== crc) throw new Error(`${name}: CRC mismatch`);
    files[name] = data;
    position += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}

function parseXml(buffer) {
  const { window } = new JSDOM("");
  const doc = new window.DOMParser().parseFromString(buffer.toString("utf8"), "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("XML is not well formed");
  return doc;
}

// -> { sheetNames: [...], sheets: { name: [[{ref, style, type, value}, ...], ...] } }
function readWorkbook(input) {
  const files = readZip(input);
  const workbook = parseXml(files["xl/workbook.xml"]);
  const rels = parseXml(files["xl/_rels/workbook.xml.rels"]);
  const targets = Object.fromEntries([...rels.getElementsByTagName("Relationship")].map((rel) => [rel.getAttribute("Id"), rel.getAttribute("Target")]));
  const sheets = {};
  const sheetNames = [];
  for (const sheet of workbook.getElementsByTagName("sheet")) {
    const name = sheet.getAttribute("name");
    sheetNames.push(name);
    const doc = parseXml(files[`xl/${targets[sheet.getAttribute("r:id")]}`]);
    sheets[name] = [...doc.getElementsByTagName("row")].map((row) => [...row.getElementsByTagName("c")].map((cell) => ({
      ref: cell.getAttribute("r"),
      style: Number(cell.getAttribute("s") || 0),
      type: cell.getAttribute("t") || "n",
      value: cell.getAttribute("t") === "inlineStr" ? cell.getElementsByTagName("t")[0].textContent : cell.getElementsByTagName("v")[0].textContent,
    })));
  }
  return { files, sheetNames, sheets, doc: (path) => parseXml(files[path]) };
}

module.exports = { readZip, readWorkbook };
