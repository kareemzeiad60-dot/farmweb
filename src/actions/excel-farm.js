// Extra sheets of the Excel export: the farm's own details, finance totals, reminders and the team.
// Together with one sheet per section they hold everything the farm has in Fieldwise.

function excelDetailsSheet() {
  const profile = farmProfile;
  const weekly = Object.values(profile.work_schedule || {}).reduce((sum, hours) => sum + (Number(hours) || 0), 0);
  const enabled = activeModuleOptions.filter((module) => profile.active_modules?.[module.key] !== false).map((module) => tr(module.label));
  const hidden = activeModuleOptions.filter((module) => profile.active_modules?.[module.key] === false).map((module) => tr(module.label));
  const total = resources.reduce((sum, resource) => sum + store[resource.id].length, 0);
  const plan = !isSupabaseMode ? "Local preview (no account)" : planHas("cloudSync") ? "Paid plan" : "Free plan";
  const where = farmSyncsToCloud() ? "In your account (cloud)" : "In this browser on this device only";
  const size = profile.farm_size ? `${profile.farm_size} ${tr(profile.unit || "")}`.trim() : "";
  const rows = [
    [tr("Detail"), tr("Value")],
    [tr("Farm name"), profile.farm_name || currentFarmName],
    [tr("Slug"), profile.slug || ""],
    [tr("Size"), size || null],
    [tr("Address"), profile.address || null],
    [tr("Location"), profile.location || null],
    [tr("Weather region"), farmRegion?.name ? `${farmRegion.name} (${farmRegion.latitude}, ${farmRegion.longitude})` : null],
    [tr("Country"), tr(profile.country || "") || null],
    [tr("Currency"), profile.currency || null],
    [tr("Organic farm"), tr(profile.organic_farm ? "Yes" : "No")],
    [tr("Default Hours Per Day"), Number(profile.default_hours_per_day) || 0],
    ...workDayNames.map((day) => [`${tr("Work hours")} · ${tr(day)}`, Number(profile.work_schedule?.[day]) || 0]),
    [tr("Weekly hours"), weekly],
    [tr("Active Modules"), enabled.join(", ") || null],
    [tr("Hidden modules"), hidden.join(", ") || null],
    [tr("Plan"), tr(plan)],
    [tr("Where your records are"), tr(where)],
    [tr("Total records"), total],
    [tr("Exported by"), currentUser?.email || null],
    [tr("Exported on"), new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC"],
  ];
  return { name: tr("Farm details"), rows, widths: [30, 52], filter: false };
}

function excelFinanceSheet() {
  const records = store["financial-records"];
  if (!records.length) return null;
  const amount = (record) => Number(record.amount) || 0;
  const income = records.filter((record) => record.type === "Income").reduce((sum, record) => sum + amount(record), 0);
  const expense = records.filter((record) => record.type === "Expense").reduce((sum, record) => sum + amount(record), 0);
  const groups = new Map();
  for (const record of records) {
    const key = `${record.type}\u0001${record.category || ""}`;
    const group = groups.get(key) || { type: record.type, category: record.category || "", count: 0, total: 0 };
    group.count += 1;
    group.total += amount(record);
    groups.set(key, group);
  }
  const header = (text) => ({ text: tr(text), style: "header" });
  const rows = [
    [{ text: tr("Finance summary"), style: "title" }],
    [],
    [header("Item"), header(`Amount (${farmProfile.currency})`)],
    [tr("Total income"), { money: income }],
    [tr("Total expenses"), { money: expense }],
    [tr("Net"), { money: income - expense }],
    [],
    [header("Record type"), header("Category"), header("Records"), header(`Amount (${farmProfile.currency})`)],
    ...[...groups.values()].sort((a, b) => String(a.type).localeCompare(String(b.type)) || b.total - a.total)
      .map((group) => [tr(String(group.type || "")), group.category || null, group.count, { money: group.total }]),
  ];
  return { name: tr("Finance summary"), header: false, freezeHeader: false, filter: false, widths: [28, 24, 12, 18], rows };
}

function excelRemindersSheet() {
  const items = collectReminders(localIsoDate(), 30);
  if (!items.length) return null;
  return {
    name: tr("Reminders"), widths: [26, 34, 14, 28],
    rows: [
      [tr("Type"), tr("Name"), tr("Due date"), tr("Status")],
      ...items.map((item) => [tr(reminderKindLabels[item.kind]), item.name || null, item.date ? { date: item.date } : null, tr(reminderWhenText(item))]),
    ],
  };
}

// Members and pending invitations, for the owner and managers of a farm that is synced to the account.
async function excelTeamRows() {
  if (!farmSyncsToCloud() || !canManageTeam()) return null;
  try {
    await loadTeam();
  } catch (error) {
    console.error("Could not load the team for the export.", error);
  }
  if (teamState.farmId !== currentFarmId || teamState.status !== "ready") return null;
  return teamState;
}

function excelTeamSheet(team) {
  if (!team || (!team.members.length && !team.invitations.length)) return null;
  const day = (value) => (value ? { date: String(value).slice(0, 10) } : null);
  return {
    name: tr("Team"), widths: [34, 14, 20, 14],
    rows: [
      [tr("Email"), tr("Role"), tr("Status"), tr("Date")],
      ...team.members.map((member) => [member.email || null, tr(roleLabel(member.role)), tr("Member"), day(member.joined_at)]),
      ...team.invitations.map((invitation) => [invitation.email || null, tr(roleLabel(invitation.role)), tr("Invitation pending"), day(invitation.created_at)]),
    ],
  };
}
