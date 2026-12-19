// Reminders: what is overdue or coming up, worked out from the farm's records.
//
// Sources: task due dates, equipment services and warranties, expected crop harvests and the start of
// planting seasons. Nothing is stored for them: the list is recalculated from the records each time.
// Browser notifications (once a day, while Fieldwise is open) are optional and off until switched on.

const reminderSettingsKey = "fieldwise-reminders-v1"; // { leadDays, browser, lastNotified: { [scope]: "YYYY-MM-DD" } }
const reminderLeadChoices = [3, 7, 14, 30];
let reminderSettingsMemory = null;

function reminderSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(reminderSettingsKey) || "{}") || {};
  } catch (error) {
    saved = reminderSettingsMemory || {};
  }
  return { leadDays: reminderLeadChoices.includes(saved.leadDays) ? saved.leadDays : 7, browser: saved.browser === true, lastNotified: saved.lastNotified || {} };
}

function saveReminderSettings(patch) {
  const next = { ...reminderSettings(), ...patch };
  reminderSettingsMemory = next;
  try {
    localStorage.setItem(reminderSettingsKey, JSON.stringify(next));
  } catch (error) {
    console.error("Could not save the reminder settings.", error);
  }
  return next;
}

// Which tasks the person is reminded about: everything for the owner, managers and local mode,
// otherwise only the tasks assigned to them.
function reminderTasks(source) {
  if (!farmSyncsToCloud() || canManageTeam()) return source.tasks;
  const mine = new Set(source["farm-workers"].filter((worker) => worker.userId === currentUser?.id).map((worker) => worker.id));
  return source.tasks.filter((task) => mine.has(task.assignedTo));
}

// Returns the reminders for `today`, most urgent first. level: "overdue" | "today" | "soon".
function collectReminders(today = localIsoDate(), leadDays = reminderSettings().leadDays, source = store, tasks = reminderTasks(source)) {
  const items = [];
  const add = (kind, resourceId, record, name, date, extra = {}) => {
    const days = daysBetween(today, date);
    if (Number.isNaN(days) || days > (extra.lead ?? leadDays)) return;
    items.push({ id: `${kind}:${record.id}`, kind, resourceId, recordId: record.id, name, date, days, level: days < 0 ? "overdue" : days === 0 ? "today" : "soon", byHours: Boolean(extra.byHours) });
  };

  for (const task of tasks) {
    if (task.status !== "Complete" && task.dueDate) add("task", "tasks", task, task.title || "", task.dueDate);
  }
  for (const record of source.equipment) {
    const service = serviceState(record, source["equipment-services"], today);
    if (service.key === "overdue" || service.key === "soon") {
      if (service.date) add("service", "equipment", record, record.name || "", service.date);
      else if (service.byHours) items.push({ id: `service:${record.id}`, kind: "service", resourceId: "equipment", recordId: record.id, name: record.name || "", date: "", days: -1, level: "overdue", byHours: true });
    }
    const warranty = String(record.status).toLowerCase() === "retired" ? { key: "none" } : warrantyState(record, today);
    if (warranty.key === "expiring") add("warranty", "equipment", record, record.name || "", warranty.date, { lead: equipmentWarrantySoonDays });
  }
  const planEnd = planEndDate();
  if (planEnd && currentRole === "owner") {
    const planLead = Math.max(leadDays, 14);
    const days = daysBetween(today, planEnd.slice(0, 10));
    if (days <= planLead) items.push({ id: "plan:" + currentFarmId, kind: "plan", resourceId: "billing", recordId: "", name: currentFarmName, date: planEnd.slice(0, 10), days, level: days < 0 ? "overdue" : days === 0 ? "today" : "soon", byHours: false });
  }
  for (const crop of source.crops) {
    if (crop.harvestDate && (crop.status === "Growing" || crop.status === "Planned")) add("harvest", "crops", crop, crop.name || "", crop.harvestDate);
  }
  for (const season of source["planting-seasons"]) {
    if (season.startDate && daysBetween(today, season.startDate) >= 0) add("season", "planting-seasons", season, season.name || "", season.startDate);
  }
  return items.sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

// "Overdue by 3 days", "Due today", "Due in 5 days" (pieces that the Arabic dictionary knows).
function reminderWhenText(item) {
  if (item.level === "overdue") return item.byHours && !item.date ? "Overdue by engine hours" : `Overdue by ${pluralDays(-item.days)}`;
  return item.level === "today" ? "Due today" : `Due in ${pluralDays(item.days)}`;
}

const reminderKindLabels = {
  plan: "Paid plan ends", task: "Task", service: "Equipment service", warranty: "Warranty ends", harvest: "Expected harvest", season: "Planting season starts",
};

function reminderLink(item) {
  if (item.kind === "plan") return "#/billing";
  return `#/${item.resourceId}/edit/${encodeURIComponent(item.recordId)}`;
}

function reminderCounts(items) {
  return {
    overdue: items.filter((item) => item.level === "overdue").length,
    today: items.filter((item) => item.level === "today").length,
    soon: items.filter((item) => item.level === "soon").length,
  };
}

function updateReminderBadge() {
  const badge = document.querySelector("#reminders-badge");
  const button = document.querySelector("#reminders-toggle");
  if (!badge || !button) return;
  const counts = reminderCounts(collectReminders());
  const total = counts.overdue + counts.today + counts.soon;
  badge.hidden = total === 0;
  badge.textContent = total > 99 ? "99+" : String(total);
  badge.classList.toggle("badge-alert", counts.overdue + counts.today > 0);
  button.setAttribute("aria-label", total ? `Reminders, ${total} to review` : "Reminders");
}

function browserNotificationsSupported() {
  return typeof window.Notification === "function";
}

// Shows one notification per day and farm, if the person turned them on and the browser allowed them.
function maybeNotifyReminders() {
  const settings = reminderSettings();
  const scope = backupScope();
  if (!settings.browser || !scope || !browserNotificationsSupported() || Notification.permission !== "granted") return;
  const today = localIsoDate();
  if (settings.lastNotified[scope] === today) return;
  const counts = reminderCounts(collectReminders());
  if (!counts.overdue && !counts.today) return;
  saveReminderSettings({ lastNotified: { ...settings.lastNotified, [scope]: today } });
  try {
    const parts = [];
    if (counts.overdue) parts.push(`${counts.overdue} overdue`);
    if (counts.today) parts.push(`${counts.today} due today`);
    if (counts.soon) parts.push(`${counts.soon} coming up`);
    new Notification(tr(`Fieldwise · ${currentFarmName}`), { body: parts.map(tr).join(isArabic() ? "، " : ", "), tag: `fieldwise-reminders-${scope}`, lang: currentLanguage, dir: isArabic() ? "rtl" : "ltr" });
  } catch (error) {
    console.error("Could not show the notification.", error); // some phones only allow notifications from a service worker
  }
}

async function setBrowserNotifications(enabled) {
  if (!enabled) {
    saveReminderSettings({ browser: false });
    showToast("Notifications are off.");
    return;
  }
  if (!browserNotificationsSupported()) {
    showToast("This browser does not support notifications.");
    return;
  }
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  saveReminderSettings({ browser: permission === "granted" });
  showToast(permission === "granted" ? "Notifications are on. You get one summary a day while Fieldwise is open." : "Notifications were not allowed. Allow them in the browser's site settings.");
  if (permission === "granted") maybeNotifyReminders();
}

if (typeof module !== "undefined" && module.exports) module.exports = { collectReminders };
