// Export to Excel (.xlsx): the farm's details, one sheet per section with readable names instead of ids,
// finance totals, reminders and the team. The extra sheets are built in excel-farm.js.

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
  const extraColumns = excelExtraColumns(resource);
  const rows = [[...header, ...extraColumns.map(([label]) => tr(label)), tr("Created"), tr("Updated")]];
  const day = (value) => (value ? { date: String(value).slice(0, 10) } : null);
  for (const record of store[resource.id]) {
    rows.push([
      ...resource.fields.map((field) => excelCellValue(field, record)),
      ...extraColumns.map(([, getValue]) => {
        const value = getValue(record);
        return value === "" || value === undefined ? null : typeof value === "string" ? tr(value) : value;
      }),
      day(record.createdAt),
      day(record.updatedAt),
    ]);
  }
  return { name: tr(resource.nav), rows };
}

// Columns worked out from other records, after the fields of the section.
function excelExtraColumns(resource) {
  if (resource.id === "equipment") {
    const services = (record) => store["equipment-services"].filter((service) => service.equipment === record.id);
    return [
      ["Warranty status", warrantyText],
      ["Next service", nextServiceText],
      ["Service records", (record) => services(record).length],
      ["Total service cost", (record) => ({ money: services(record).reduce((sum, service) => sum + (Number(service.cost) || 0), 0) })],
    ];
  }
  if (resource.id === "crop-fields") return [["Crops", (record) => store.crops.filter((crop) => crop.field === record.id).length]];
  return [];
}

// resourceId: export just that section (even when empty). Without it: every section that has records.
function buildExcelSheets(resourceId, { team = null } = {}) {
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
  return [
    summary, excelDetailsSheet(), ...filled.map(excelSheetForResource),
    excelFinanceSheet(), excelRemindersSheet(), excelTeamSheet(team),
  ].filter(Boolean);
}

async function exportExcel(resourceId) {
  try {
    const team = resourceId ? null : await excelTeamRows();
    const sheets = buildExcelSheets(resourceId, { team });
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
