// Backups page: automatic copies kept in this browser for the current farm.

function renderBackupsPage() {
  const heading = `<div class="page-heading"><div><p class="eyebrow">DATA</p><h1>Backups</h1>
    <p class="page-subtitle">Copies of ${escapeHtml(currentFarmName)} kept in this browser.</p></div></div>`;

  if (!backupScope()) {
    return `${heading}<section class="panel-card empty-state"><span class="empty-symbol">!</span><h2>Choose a farm first</h2>
      <p>Backups are kept for each farm. Pick one from the farm menu.</p></section>`;
  }

  const auto = autoBackupEnabled();
  const canRestore = canEditRecords();
  let list;
  if (backupState.status === "loading" || backupState.status === "idle") {
    list = '<p class="team-note" role="status">Loading backups…</p>';
  } else if (backupState.status === "error") {
    list = `<p class="team-note" role="alert">Backups could not be read: ${escapeHtml(backupState.error)}</p>`;
  } else if (!backupState.items.length) {
    list = `<p class="team-note">No backups yet. ${auto ? "One is saved automatically after you change a record." : "Automatic backups are off; use “Back up now”."}</p>`;
  } else {
    const rows = backupState.items.map((item) => `<tr>
      <td>${escapeHtml(formatBackupTime(item.createdAt))}</td>
      <td><span class="status-pill">${escapeHtml(backupReasonLabels[item.reason] || item.reason)}</span></td>
      <td>${item.where === "cloud" ? "Cloud" : "This browser"}</td>
      <td>${escapeHtml(String(item.total))}</td>
      <td class="row-actions">
        ${canRestore ? `<button class="row-action" type="button" data-action="restore-backup" data-where="${item.where}" data-id="${escapeHtml(item.id)}">Restore</button>` : ""}
        <button class="row-action" type="button" data-action="download-backup" data-where="${item.where}" data-id="${escapeHtml(item.id)}">Download</button>
        ${item.where === "cloud" && !canManageTeam() ? "" : `<button class="row-action danger-action" type="button" data-action="delete-backup" data-where="${item.where}" data-id="${escapeHtml(item.id)}">Delete</button>`}
      </td>
    </tr>`).join("");
    list = `<div class="table-wrap"><table class="data-table">
      <thead><tr><th scope="col">Saved</th><th scope="col">Type</th><th scope="col">Kept in</th><th scope="col">Records</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  const notPersistent = backupState.status === "ready" && !backupState.persistent
    ? '<p class="team-note" role="alert">This browser does not allow saving backups (for example in a private window). Copies last only until you close or reload this page. Use “Download a backup file” to keep one.</p>'
    : "";

  const latest = backupState.items.find((item) => item.where === "browser");
  const protection = backupState.protectedFromClearing;
  const facts = [
    ...(isSupabaseMode ? [["Plan", farmSyncsToCloud() ? "Paid: records sync to your account" : "Free: records stay in this browser"]] : []),
    ["Where your records are",
      farmSyncsToCloud() ? "In your account (cloud), shared with the people on this farm" : "In this browser on this device only"],
    ["Last change saved", lastSavedAt ? formatClock(lastSavedAt) + " today" : "No changes in this session"],
    ["Latest copy in this browser", latest ? formatBackupTime(latest.createdAt) : (backupState.status === "ready" ? "None yet" : "…")],
    ...(cloudBackupsVisible() ? [["Latest copy in the cloud", backupState.status !== "ready" ? "…" : (backupState.items.find((item) => item.where === "cloud") ? formatBackupTime(backupState.items.find((item) => item.where === "cloud").createdAt) : "None yet")]] : []),
    ["Latest backup file you downloaded", lastFileBackupAt() ? formatBackupTime(lastFileBackupAt()) : "Never"],
    ...(protection === null ? [] : [["Protected from automatic clearing", protection ? "Yes" : "Not yet — “Back up now” asks the browser for it"]]),
  ];
  const safety = `<section class="panel-card team-card" aria-label="Data safety">
      <div class="card-heading"><div><p class="eyebrow">DATA SAFETY</p><h2>${farmSyncsToCloud() ? "Your records are stored in your account" : "Your records are stored in this browser"}</h2></div></div>
      <dl class="safety-list">${facts.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>
      <p class="team-note">${farmSyncsToCloud()
        ? "Every change is saved to your account before it is shown as saved. The copies below are an extra safety net kept on this device."
        : "Your records are not sent to a server. If this browser's data is cleared, or you use another computer, your records are not there, so keep a backup file somewhere safe."}</p>
    </section>`;

  return `${heading}
    ${safety}
    <section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">BACK UP</p><h2>Protect your records</h2></div></div>
      <p class="team-note">The last ${autoBackupLimit} copies are kept for this farm. They live in this browser only: clearing the site's data deletes them, so also download a file now and then.</p>
      ${notPersistent}
      ${renderBackupTargetChoice()}
      ${backupState.cloudError ? `<p class="team-note" role="alert">${escapeHtml(backupState.cloudError)}</p>` : ""}
      <label class="check-field" for="auto-backup-toggle"><input id="auto-backup-toggle" type="checkbox" ${auto ? "checked" : ""}> <span>Save a copy automatically after changes</span></label>
      <div class="form-actions">
        <button class="button button-green" type="button" data-action="backup-now">Back up now</button>
        <button class="button button-quiet" type="button" data-action="export-all">Download a backup file</button>
        <button class="button button-quiet" type="button" data-action="restore-from-file">Restore from a file</button>
      </div>
    </section>
    <section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">SAVED COPIES</p><h2>${backupState.status === "ready" ? backupState.items.length : "…"} in this browser</h2></div></div>
      ${list}
      <p class="team-note">Restoring puts the records of a backup back and replaces the current copy of each one. Records added after the backup are kept.</p>
    </section>`;
}

// Where to keep copies. Cloud copies are stored in the Supabase database, so they survive a cleared browser
// and can be restored from another device. They need a signed-in account that can edit the farm.
function renderBackupTargetChoice() {
  if (!cloudBackupsAvailable) return "";
  if (farmKeepsDataInBrowser()) {
    return `<p class="team-note">Cloud copies, and cloud sync for your records, are part of the paid plan. <a href="${plansPageHref}">See plans</a></p>`;
  }
  if (!isSupabaseMode) {
    return '<p class="team-note">Sign in to also keep backup copies in the cloud, where they survive a cleared browser and work from any device.</p>';
  }
  const target = backupTarget();
  const allowed = cloudBackupsAllowed();
  return `<fieldset class="backup-target"><legend>Where to keep backup copies</legend>
    <label class="check-field"><input type="radio" name="backup-target" value="browser" ${target === "browser" ? "checked" : ""}> <span>This browser only</span></label>
    <label class="check-field"><input type="radio" name="backup-target" value="cloud" ${target === "cloud" ? "checked" : ""} ${allowed ? "" : "disabled"}> <span>This browser and the cloud (Supabase database)</span></label>
    ${allowed ? "" : '<small class="team-note">Your role is read-only, so it cannot save cloud copies.</small>'}
    <small class="team-note">Cloud copies count as part of your farm's data: every member can see them, and owners and managers can delete them. The last 10 are kept.</small>
  </fieldset>`;
}
