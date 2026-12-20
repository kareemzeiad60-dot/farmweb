const test = require("node:test");
const assert = require("node:assert/strict");
const { buildXlsx, xlsxCrc32, xlsxDateSerial, xlsxColumnName, xlsxSheetName } = require("../src/services/xlsx.js");
const { readWorkbook } = require("./helpers/xlsx-read.js");

test("crc32 matches the reference value", () => {
  assert.equal(xlsxCrc32(Buffer.from("123456789")), 0xcbf43926);
  assert.equal(xlsxCrc32(Buffer.alloc(0)), 0);
});

test("column names and date serials", () => {
  assert.deepEqual([0, 1, 25, 26, 27, 701, 702].map(xlsxColumnName), ["A", "B", "Z", "AA", "AB", "ZZ", "AAA"]);
  assert.equal(xlsxDateSerial("1900-03-01"), 61);
  assert.equal(xlsxDateSerial("2026-11-29"), 46355);
  assert.equal(xlsxDateSerial("2026-11-29T10:00:00Z"), 46355);
  assert.equal(xlsxDateSerial("not a date"), null);
});

test("sheet names are cleaned, shortened and unique", () => {
  const used = new Set();
  assert.equal(xlsxSheetName("Crops: [2026]/x*?", used), "Crops 2026 x");
  assert.equal(xlsxSheetName("crops 2026 x", used), "crops 2026 x 2");
  assert.equal(xlsxSheetName("A".repeat(50), used).length, 31);
  assert.equal(xlsxSheetName("", used), "Sheet");
  const long = "B".repeat(40);
  xlsxSheetName(long, used);
  assert.equal(xlsxSheetName(long, used).length, 31, "suffix keeps the 31 character limit");
});

for (const compress of [false, true]) {
  test(`workbook round trip (${compress ? "deflate" : "stored"})`, async () => {
    const bytes = await buildXlsx([
      { name: "People", rows: [["Name", "Joined", "Salary", "Note", "Count"],
        ["Ahmed \u0623\u062d\u0645\u062f", { date: "2026-11-29" }, { money: 1234.5 }, "=1+1 & <b>\"q\"</b>", 3],
        ["Mona", { date: "bad date" }, { money: NaN }, "  padded  ", null],
        ["Long", null, null, "x".repeat(40000), 0]] },
      { name: "Info", header: false, freezeHeader: false, filter: false, widths: [20, 8], rows: [[{ text: "Title", style: "title" }], [{ text: "note", style: "muted" }]] },
    ], { compress });
    const book = readWorkbook(bytes);
    assert.deepEqual(book.sheetNames, ["People", "Info"]);

    const people = book.sheets.People;
    assert.deepEqual(people[0].map((cell) => [cell.value, cell.style]), [["Name", 1], ["Joined", 1], ["Salary", 1], ["Note", 1], ["Count", 1]], "header cells use the header style");
    assert.equal(people[1][0].value, "Ahmed \u0623\u062d\u0645\u062f");
    assert.deepEqual([people[1][1].type, people[1][1].style, people[1][1].value], ["n", 2, "46355"], "dates are real Excel dates");
    assert.deepEqual([people[1][2].style, people[1][2].value], [3, "1234.5"], "money has the money format");
    assert.deepEqual([people[1][3].type, people[1][3].value], ["inlineStr", "=1+1 & <b>\"q\"</b>"], "formula-looking text stays a string");
    assert.equal(people[1][4].value, "3");
    assert.equal(people[2][1].value, "bad date", "an unparsable date is kept as text");
    assert.equal(people[2].some((cell) => cell.ref === "C3"), false, "NaN money becomes an empty cell");
    assert.equal(people[2][2].value, "  padded  ", "spaces are preserved");
    assert.equal(people[3].find((cell) => cell.ref === "D4").value.length, 32000, "very long text is clipped");
    assert.equal(people[3].find((cell) => cell.ref === "E4").value, "0", "zero is a value, not blank");

    const sheet = book.doc("xl/worksheets/sheet1.xml");
    assert.ok(sheet.getElementsByTagName("pane")[0], "header row frozen");
    assert.equal(sheet.getElementsByTagName("autoFilter")[0].getAttribute("ref"), "A1:E4");
    assert.equal(sheet.getElementsByTagName("dimension")[0].getAttribute("ref"), "A1:E4");
    const info = book.doc("xl/worksheets/sheet2.xml");
    assert.equal(info.getElementsByTagName("pane").length, 0);
    assert.equal(info.getElementsByTagName("autoFilter").length, 0);
    assert.equal(book.sheets.Info[0][0].style, 4);
    assert.ok(book.files["xl/styles.xml"].toString().includes("numFmtId=\"164\""));
  });
}

test("a workbook needs a sheet, and markup characters never break the XML", async () => {
  await assert.rejects(() => buildXlsx([]), /at least one sheet/);
  const bytes = await buildXlsx([{ name: "Odd & <name>", rows: [["a\u0001b\u0008c <d> & \"e\""]] }], { compress: false });
  const book = readWorkbook(bytes);
  assert.deepEqual(book.sheetNames, ["Odd & <name>"]);
  assert.equal(book.sheets["Odd & <name>"][0][0].value, "abc <d> & \"e\"", "control characters are removed, markup is escaped");
});

test("a very large sheet builds (spreading its rows used to overflow the call stack) and Excel's row limit is a clear error", async () => {
  const rows = Array.from({ length: 250000 }, (_, index) => [`Row ${index}`]);
  const bytes = await buildXlsx([{ name: "Big", rows }]);
  assert.ok(bytes.length > 1000000, "250,000 rows made a real file");
  await assert.rejects(() => buildXlsx([{ name: "Too big", rows: new Array(1048577).fill(["x"]) }]), /1048576 rows/);
});
