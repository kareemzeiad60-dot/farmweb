// Export to Excel (.xlsx): one sheet per section, readable names instead of ids.

function excelRecordLabel(record) {
  return record.name || record.hiveNumber || record.title || record.id;
}

function excelCellValue(field, record) {
  const value = record[field.name];
  if (value === undefined || value === null || value === "") return null;
  const type = field.type || "text";
  if (type === "relation") {
    const related = store[field.relation]?.find((item) => item.id === value);
    return related ? excelRecordLabel(related) : tr("(deleted)");
  }
  if (type === "number") {
    const number = Number(value);
    if (!Number.isFinite(number)) return String(value);
    return ["amount", "cost", "purchaseCost"].includes(field.name) ? { money: number } : number;
  }
  if (type === "date") return { date: String(value).slice(0, 10) };
  if (type === "select") return tr(String(value));
  if (type === "checkbox") return tr(value ? "Yes" : "No");
  return String(value);
}

function excelSheetForResource(resource) {
  const header = resource.fields.map((field) => tr(
    field.name === "amount" && resource.id === "financial-records" ? `Amount (${farmProfile.currency})` : field.label,
  ));
  const extraColumns = resource.id === "equipment"
    ? [["Warranty status", warrantyText], ["Next service", nextServiceText]]
    : [];
  const rows = [[...header, ...extraColumns.map(([label]) => tr(label)), tr("Created")]];
  for (const record of store[resource.id]) {
    rows.push([
      ...resource.fields.map((field) => excelCellValue(field, record)),
      ...extraColumns.map(([, getText]) => tr(getText(record)) || null),
      record.createdAt ? { date: String(record.createdAt).slice(0, 10) } : null,
    ]);
  }
  return { name: tr(resource.nav), rows };
}

// resourceId: export just that section (even when empty). Without it: every section that has records.
function buildExcelSheets(resourceId) {
  if (resourceId) return [excelSheetForResource(resourceById.get(resourceId))];
  const filled = resources.filter((resource) => store[resource.id].length);
  if (!filled.length) return [];
  const summary = {
    name: tr("Summary"), header: false, freezeHeader: false, filter: false, widths: [34, 12],
    rows: [
      [{ text: tr("Fieldwise export"), style: "title" }],
      [{ text: `${currentFarmName} · ${localIsoDate()}`, style: "muted" }],
      [],
      [{ text: tr("Section"), style: "header" }, { text: tr("Records"), style: "header" }],
      ...filled.map((resource) => [tr(resource.nav), store[resource.id].length]),
    ],
  };
  return [summary, ...filled.map(excelSheetForResource)];
}

async function exportExcel(resourceId) {
  try {
    const sheets = buildExcelSheets(resourceId);
    if (!sheets.length) {
      showToast("There are no records to export yet.");
      return;
    }
    const bytes = await buildXlsx(sheets);
    const base = resourceId ? slugifyFarmName(resourceById.get(resourceId).nav) : slugifyFarmName(currentFarmName) || "farm";
    downloadFile(new Blob([bytes], { type: xlsxMimeType }), `fieldwise-${base || "export"}-${localIsoDate()}.xlsx`);
    const total = resourceId ? store[resourceId].length : resources.reduce((sum, resource) => sum + store[resource.id].length, 0);
    showToast(`Excel file downloaded · ${total} ${total === 1 ? "record" : "records"}.`, "success");
  } catch (error) {
    console.error("Could not create the Excel file.", error);
    showToast("Could not create the Excel file.");
  }
}
