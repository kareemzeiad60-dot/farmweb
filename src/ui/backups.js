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
      <td>${escapeHtml(String(item.total))}</td>
      <td class="row-actions">
        ${canRestore ? `<button class="row-action" type="button" data-action="restore-backup" data-id="${escapeHtml(item.id)}">Restore</button>` : ""}
        <button class="row-action" type="button" data-action="download-backup" data-id="${escapeHtml(item.id)}">Download</button>
        <button class="row-action danger-action" type="button" data-action="delete-backup" data-id="${escapeHtml(item.id)}">Delete</button>
      </td>
    </tr>`).join("");
    list = `<div class="table-wrap"><table class="data-table">
      <thead><tr><th scope="col">Saved</th><th scope="col">Type</th><th scope="col">Records</th><th scope="col"><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rows}</tbody></table></div>`;
  }

  const notPersistent = backupState.status === "ready" && !backupState.persistent
    ? '<p class="team-note" role="alert">This browser does not allow saving backups (for example in a private window). Copies last only until you close or reload this page. Use “Download a backup file” to keep one.</p>'
    : "";

  return `${heading}
    <section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">BACK UP</p><h2>Protect your records</h2></div></div>
      <p class="team-note">The last ${autoBackupLimit} copies are kept for this farm. They live in this browser only: clearing the site's data deletes them, so also download a file now and then.</p>
      ${notPersistent}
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
