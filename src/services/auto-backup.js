// Automatic backups kept inside this browser, one set per farm.
//
// Copies are stored in IndexedDB (separate from the localStorage that holds the live data, so they do not
// compete for its small quota). The last few are kept for each farm: the local workspace in local mode, or
// each cloud farm when signed in. They protect against a wrong edit, a bad import or a cleared localStorage.
// They live in this browser only: clearing site data deletes them, so keep downloaded files as well.

const autoBackupDbName = "fieldwise-backups-v1";
const autoBackupSettingKey = "fieldwise-auto-backup-v1";
const autoBackupLimit = 10; // copies kept per farm; the oldest are removed first
let autoBackupQuietMs = 15 * 1000; // wait this long after the last change
let autoBackupMinGapMs = 5 * 60 * 1000; // and at least this long after the previous automatic copy

let autoBackupDbPromise = null;
const memoryBackups = []; // used when IndexedDB is unavailable (private windows, old browsers)
const sessionBackedUpScopes = new Set();
let autoBackupTimer = null;
let autoBackupScheduledScope = null;
let backupState = { scope: null, status: "idle", items: [], persistent: true, error: "", protectedFromClearing: null, cloudError: "" };

// ---- Data-safety status shown to the user ----
const fileBackupKey = "fieldwise-file-backup-v1"; // { [scope]: { downloadedAt, snoozedUntil } }
const fileBackupReminderDays = 14;
const fileBackupSnoozeDays = 7;
let fileBackupMemory = {};
let lastSavedAt = null; // when the last change was saved in this session

function readFileBackupInfo() {
  try {
    return { ...fileBackupMemory, ...(JSON.parse(localStorage.getItem(fileBackupKey) || "{}") || {}) };
  } catch (error) {
    return { ...fileBackupMemory };
  }
}

function writeFileBackupInfo(scope, patch) {
  const all = readFileBackupInfo();
  all[scope] = { ...(all[scope] || {}), ...patch };
  fileBackupMemory = all;
  try {
    localStorage.setItem(fileBackupKey, JSON.stringify(all));
  } catch (error) {
    console.error("Could not remember the backup reminder.", error);
  }
}

// Called whenever a backup file is downloaded for the current farm.
function noteFileBackupDownloaded() {
  const scope = backupScope();
  if (!scope) return;
  writeFileBackupInfo(scope, { downloadedAt: new Date().toISOString(), snoozedUntil: null });
  render(); // hides the reminder and refreshes the status on the Backups page
}

function snoozeFileBackupReminder() {
  const scope = backupScope();
  if (scope) writeFileBackupInfo(scope, { snoozedUntil: new Date(Date.now() + fileBackupSnoozeDays * 864e5).toISOString() });
}

function lastFileBackupAt() {
  const scope = backupScope();
  return (scope && readFileBackupInfo()[scope]?.downloadedAt) || null;
}

// Local mode keeps the only copy in this browser, so remind the user to keep a file when there is data
// and none was downloaded for a while. Cloud farms are already stored in the account.
function shouldRemindFileBackup() {
  const scope = backupScope();
  if (!scope || farmSyncsToCloud() || !canEditRecords()) return false;
  if (!resources.some((resource) => store[resource.id].length)) return false;
  const info = readFileBackupInfo()[scope] || {};
  if (info.snoozedUntil && Date.parse(info.snoozedUntil) > Date.now()) return false;
  return !info.downloadedAt || Date.now() - Date.parse(info.downloadedAt) > fileBackupReminderDays * 864e5;
}

// Ask the browser not to clear this site's data when it is short of space. true / false, or null if unknown.
async function requestPersistentStorage() {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return Boolean(await navigator.storage.persist());
  } catch (error) {
    return null;
  }
}

async function readStoragePersistence() {
  try {
    return navigator.storage?.persisted ? Boolean(await navigator.storage.persisted()) : null;
  } catch (error) {
    return null;
  }
}

function noteSaved() {
  lastSavedAt = new Date();
  updateSaveStatus();
}

function formatClock(date) {
  return date.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });
}

function saveStatusText() {
  const where = farmSyncsToCloud() ? "Synced to your account" : "Saved in this browser";
  return lastSavedAt ? `${where} · ${formatClock(lastSavedAt)}` : where;
}

function updateSaveStatus() {
  const element = document.querySelector("#topbar-context");
  if (!element) return;
  element.innerHTML = `<span class="context-dot ${farmSyncsToCloud() ? "" : "context-dot-local"}"></span>${escapeHtml(saveStatusText())}`;
  element.title = farmSyncsToCloud()
    ? "Your records are stored in your account."
    : "Your records are stored in this browser only. Download a backup file to keep a copy elsewhere.";
}

let autoBackupSettingInMemory = null; // used when localStorage cannot be read or written

function autoBackupEnabled() {
  if (autoBackupSettingInMemory !== null) return autoBackupSettingInMemory;
  try {
    return localStorage.getItem(autoBackupSettingKey) !== "off";
  } catch (error) {
    return true;
  }
}

function setAutoBackupEnabled(enabled) {
  autoBackupSettingInMemory = enabled;
  try {
    localStorage.setItem(autoBackupSettingKey, enabled ? "on" : "off");
  } catch (error) {
    console.error("Could not save the automatic backup setting.", error);
  }
  if (!enabled) window.clearTimeout(autoBackupTimer);
}

// ---- Where copies are kept: this browser only, or the browser and the cloud (Supabase) ----
const backupTargetKey = "fieldwise-backup-target-v1"; // { [scope]: "browser" | "cloud" }
let backupTargetMemory = {};
let cloudBackupErrorAt = 0;

function cloudBackupsAllowed() {
  return cloudBackupsAvailable && farmSyncsToCloud() && planHas("cloudBackups") && Boolean(sb && currentUser) && canEditRecords();
}

function cloudBackupsVisible() {
  return cloudBackupsAvailable && farmSyncsToCloud() && planHas("cloudBackups") && Boolean(sb && currentUser);
}

function readBackupTargets() {
  try {
    return { ...backupTargetMemory, ...(JSON.parse(localStorage.getItem(backupTargetKey) || "{}") || {}) };
  } catch (error) {
    return { ...backupTargetMemory };
  }
}

function backupTarget() {
  const scope = backupScope();
  return scope && readBackupTargets()[scope] === "cloud" && cloudBackupsAllowed() ? "cloud" : "browser";
}

function setBackupTarget(target) {
  const scope = backupScope();
  if (!scope) return;
  backupTargetMemory = { ...readBackupTargets(), [scope]: target };
  try {
    localStorage.setItem(backupTargetKey, JSON.stringify(backupTargetMemory));
  } catch (error) {
    console.error("Could not save where backups are kept.", error);
  }
}

function reportCloudBackupError(error) {
  console.error("Could not save the cloud backup.", error);
  if (Date.now() - cloudBackupErrorAt < 60 * 1000) return;
  cloudBackupErrorAt = Date.now();
  showToast(isMissingTableError(error)
    ? "Cloud backups are not set up yet. Run supabase/migrations/006_farm_backups.sql in the Supabase SQL editor."
    : `The cloud backup was not saved: ${error.message || "Cloud service request failed."}`);
}

// Saves `row` (made by saveBackup) as a copy in the farm's cloud backups when the user chose that.
async function saveCloudBackup(row) {
  if (backupTarget() !== "cloud") return false;
  const farmId = currentFarmId;
  const { data: latest, error: latestError } = await sb.from("farm_backups").select("digest")
    .eq("farm_id", farmId).order("created_at", { ascending: false }).limit(1);
  if (latestError) throw latestError;
  if ((row.reason === "auto" || row.reason === "opening") && latest?.[0]?.digest === row.digest) return false;
  const { error } = await sb.from("farm_backups").insert({
    farm_id: farmId, reason: row.reason, total: row.total, digest: row.digest, payload: row.payload,
  });
  if (error) throw error;
  return true;
}

async function listCloudBackups() {
  const farmId = currentFarmId;
  const { data, error } = await sb.from("farm_backups").select("id, created_at, reason, total, digest")
    .eq("farm_id", farmId).order("created_at", { ascending: false }).limit(autoBackupLimit);
  if (error) throw error;
  return (data || []).map((row) => ({ id: row.id, where: "cloud", createdAt: row.created_at, reason: row.reason, total: row.total, digest: row.digest }));
}

// Which set of backups the current data belongs to. null while a signed-in user has no farm selected.
function backupScope() {
  if (!isSupabaseMode) return "local";
  return currentFarmId ? `farm:${currentFarmId}` : null;
}

function openBackupDatabase() {
  if (!window.indexedDB) return Promise.resolve(null);
  if (!autoBackupDbPromise) {
    autoBackupDbPromise = new Promise((resolve) => {
      let request;
      try {
        request = window.indexedDB.open(autoBackupDbName, 1);
      } catch (error) {
        resolve(null);
        return;
      }
      request.onupgradeneeded = () => {
        const snapshots = request.result.createObjectStore("snapshots", { keyPath: "id" });
        snapshots.createIndex("scope", "scope");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    });
  }
  return autoBackupDbPromise;
}

function idbRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function backupRows(scope) {
  const db = await openBackupDatabase();
  if (!db) return memoryBackups.filter((row) => row.scope === scope);
  const rows = await idbRequest(db.transaction("snapshots").objectStore("snapshots").index("scope").getAll(scope));
  return rows;
}

async function putBackupRow(row) {
  const db = await openBackupDatabase();
  if (!db) {
    memoryBackups.push(row);
    return;
  }
  await idbRequest(db.transaction("snapshots", "readwrite").objectStore("snapshots").put(row));
}

async function deleteBackupRow(id) {
  const db = await openBackupDatabase();
  if (!db) {
    const index = memoryBackups.findIndex((row) => row.id === id);
    if (index >= 0) memoryBackups.splice(index, 1);
    return;
  }
  await idbRequest(db.transaction("snapshots", "readwrite").objectStore("snapshots").delete(id));
}

// A short fingerprint of the records, so identical data is not saved twice in a row.
function backupDigest(text) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return `${text.length}:${hash.toString(16)}`;
}

function countBackupRecords(records) {
  return Object.values(records).reduce((total, rows) => total + (Array.isArray(rows) ? rows.length : 0), 0);
}

// Saves a copy of `source` (the current data by default). `reason` is one of
// "auto", "opening", "manual" or "before-restore". Resolves to the saved row, or null when nothing was saved.
// The data is read right away, before any await, so later edits cannot slip into the copy.
async function saveBackup(reason, source = store) {
  const scope = backupScope();
  if (!scope) return null;
  const payload = buildWorkspaceExport(null, source);
  const total = countBackupRecords(payload.records);
  if (!total) return null;
  const digest = backupDigest(JSON.stringify(payload.records));
  const farmName = currentFarmName;

  const existing = (await backupRows(scope)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const skipIfSame = reason === "auto" || reason === "opening";

  const row = { id: makeId(), scope, createdAt: new Date().toISOString(), reason, farmName, total, digest, payload };
  const keepInBrowser = !(skipIfSame && existing[0]?.digest === digest);
  if (keepInBrowser) {
    await putBackupRow(row);
    for (const old of existing.slice(autoBackupLimit - 1)) await deleteBackupRow(old.id);
  }
  if (backupScope() !== scope) return keepInBrowser ? row : null; // the farm was switched meanwhile
  try {
    await saveCloudBackup(row);
  } catch (error) {
    reportCloudBackupError(error);
  }
  if (backupState.scope === scope && getRoute().page === "backups") void loadBackups();
  return keepInBrowser ? row : null;
}

// Called by commit() before data changes: keep one copy of how the farm looked before this session's first edit.
function noteBeforeChange() {
  const scope = backupScope();
  if (!scope || sessionBackedUpScopes.has(scope) || !autoBackupEnabled()) return;
  sessionBackedUpScopes.add(scope);
  saveBackup("opening").catch((error) => console.error("Could not save the automatic backup.", error));
}

// Called by commit() after data changed: save a copy once things go quiet.
function scheduleAutoBackup() {
  if (!autoBackupEnabled()) return;
  const scope = backupScope();
  if (!scope) return;
  window.clearTimeout(autoBackupTimer);
  autoBackupScheduledScope = scope;
  autoBackupTimer = window.setTimeout(async () => {
    if (backupScope() !== autoBackupScheduledScope) return;
    try {
      const rows = await backupRows(autoBackupScheduledScope);
      const latestAuto = rows.filter((row) => row.reason === "auto").map((row) => row.createdAt).sort().pop();
      const wait = latestAuto ? Date.parse(latestAuto) + autoBackupMinGapMs - Date.now() : 0;
      if (wait > 0) {
        autoBackupTimer = window.setTimeout(() => scheduleAutoBackup(), wait);
        return;
      }
      await saveBackup("auto");
    } catch (error) {
      console.error("Could not save the automatic backup.", error);
    }
  }, autoBackupQuietMs);
}

// Loads the list shown on the Backups page. It leaves out the (large) data of each copy.
async function loadBackups() {
  const scope = backupScope();
  if (!scope) {
    backupState = { scope: null, status: "idle", items: [], persistent: true, error: "", protectedFromClearing: null, cloudError: "" };
    return;
  }
  if (backupState.scope !== scope) backupState = { scope, status: "loading", items: [], persistent: true, error: "", protectedFromClearing: null, cloudError: "" };
  try {
    const db = await openBackupDatabase();
    const rows = (await backupRows(scope)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const protectedFromClearing = await readStoragePersistence();
    let cloudItems = [];
    let cloudError = "";
    if (cloudBackupsVisible()) {
      try {
        cloudItems = await listCloudBackups();
      } catch (error) {
        console.error("Could not read the cloud backups.", error);
        cloudError = isMissingTableError(error)
          ? "Cloud backups are not set up yet. Run supabase/migrations/006_farm_backups.sql in the Supabase SQL editor."
          : error.message || "Cloud backups could not be read.";
      }
    }
    if (backupScope() !== scope) return;
    const localItems = rows.map(({ payload, ...summary }) => ({ ...summary, where: "browser" }));
    backupState = {
      scope, status: "ready", persistent: Boolean(db), error: "", protectedFromClearing, cloudError,
      items: [...localItems, ...cloudItems].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    };
  } catch (error) {
    console.error("Could not read the browser backups.", error);
    if (backupScope() !== scope) return;
    backupState = { scope, status: "error", items: [], persistent: true, error: error.message || "Backups could not be read.", protectedFromClearing: null, cloudError: "" };
  }
  if (getRoute().page === "backups") render();
}

async function findBackup(id, where = "browser") {
  const scope = backupScope();
  if (!scope) return null;
  if (where === "cloud") {
    const { data, error } = await sb.from("farm_backups").select("id, created_at, total, payload")
      .eq("id", id).eq("farm_id", currentFarmId).maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, createdAt: data.created_at, total: data.total, payload: data.payload } : null;
  }
  return (await backupRows(scope)).find((row) => row.id === id) || null;
}

async function backupNow() {
  void requestPersistentStorage();
  const row = await saveBackup("manual");
  showToast(row ? "Backup saved in this browser." : "There are no records to back up yet.");
  await loadBackups();
}

async function downloadBackup(id, where) {
  const row = await findBackup(id, where);
  if (!row) {
    showToast("That backup is no longer available.");
    return;
  }
  downloadFile(new Blob([JSON.stringify(row.payload, null, 2)], { type: "application/json" }), backupFileName());
  noteFileBackupDownloaded();
  showToast("Backup file downloaded.");
}

async function restoreBackup(id, where) {
  if (!canEditRecords()) {
    showToast("Your role is read-only.");
    return;
  }
  const row = await findBackup(id, where);
  if (!row) {
    showToast("That backup is no longer available.");
    return;
  }
  const when = formatBackupTime(row.createdAt);
  if (!window.confirm(`Restore the backup from ${when}? Its ${row.total} record(s) are put back, replacing the current copy of each. Records added since then are kept. A copy of today's data is saved first.`)) return;
  await saveBackup("before-restore");
  await importWorkspacePayload(row.payload, "Backup restored.");
  await loadBackups();
}

async function removeBackup(id, where) {
  if (!window.confirm(`Delete this backup from ${where === "cloud" ? "the cloud" : "this browser"}? This cannot be undone.`)) return;
  if (where === "cloud") {
    if (!canManageTeam()) {
      showToast("Only the farm owner and managers can delete cloud backups.");
      return;
    }
    const { error } = await sb.from("farm_backups").delete().eq("id", id).eq("farm_id", currentFarmId);
    if (error) throw error;
  } else {
    await deleteBackupRow(id);
  }
  await loadBackups();
}

// The choice on the Backups page: keep copies in the browser only, or in the browser and the cloud.
async function chooseBackupTarget(target) {
  if (target === "cloud" && !cloudBackupsAllowed()) {
    showToast("Cloud backups need a signed-in account that can edit this farm.");
    await loadBackups();
    return;
  }
  setBackupTarget(target);
  showToast(target === "cloud" ? "Copies are now kept in the browser and in the cloud." : "Copies are now kept in this browser only.");
  if (target === "cloud") await saveBackup("auto"); // a first cloud copy right away
  await loadBackups();
}

function formatBackupTime(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString(uiLocale(), { dateStyle: "medium", timeStyle: "short" });
}

const backupReasonLabels = {
  auto: "Automatic",
  opening: "Before this session's changes",
  manual: "Saved by you",
  "before-restore": "Before a restore",
};
