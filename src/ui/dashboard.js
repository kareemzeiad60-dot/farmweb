// Dashboard page.

function renderDashboard() {
  const canEdit = canEditRecords();
  const recent = resources.filter((resource) => resource.id !== "users").flatMap((resource) => store[resource.id].map((record) => ({
    resource, record,
  }))).sort((a, b) => String(b.record.updatedAt || b.record.createdAt || "").localeCompare(String(a.record.updatedAt || a.record.createdAt || ""))).slice(0, 5);

  return `
    <div class="page-heading">
      <div><p class="eyebrow">FARM WORKSPACE</p><h1>Dashboard</h1><p class="page-subtitle">A clear view of your fields, animals, and daily work.</p></div>
      ${canEdit ? '<a class="button button-green" href="#/tasks/new">＋ New task</a>' : ""}
    </div>
    ${shouldRemindFileBackup() ? `<section class="panel-card backup-reminder" role="status">
      <div><p class="eyebrow">KEEP A SAFE COPY</p>
      <p class="team-note"><span>Your records are saved in this browser only.</span> ${lastFileBackupAt() ? `<span>You last downloaded a backup file on</span> <span>${escapeHtml(formatBackupTime(lastFileBackupAt()))}</span>.` : "<span>You have not downloaded a backup file yet.</span>"} <span>A file keeps your farm safe if the browser's data is cleared or you change computers.</span></p></div>
      <div class="form-actions"><button class="button button-green" type="button" data-action="export-all">Download a backup file</button>
      <button class="button button-quiet" type="button" data-action="snooze-backup-reminder">Remind me later</button></div>
    </section>` : ""}
    <div class="dashboard-columns">
      <section class="panel-card recent-card">
        <div class="card-heading"><div><p class="eyebrow">LATEST CHANGES</p><h2>Recent records</h2></div><a class="text-link" href="#/tasks">View tasks</a></div>
        ${recent.length ? `<div class="recent-list">${recent.map(({ resource, record }) => `
          <a class="recent-row" href="#/${resource.id}/edit/${encodeURIComponent(record.id)}">
            <span class="recent-icon">${navigationIcon(resource.id)}</span>
            <span class="recent-copy"><strong>${escapeHtml(record.name || record.title || record.description || resource.singular)}</strong><small>${escapeHtml(resource.nav)} · ${escapeHtml(formatDate((record.updatedAt || record.createdAt || "").slice(0, 10)) || "Just now")}</small></span>
            <span class="recent-arrow">›</span>
          </a>`).join("")}</div>` : `<div class="empty-recent"><span class="empty-symbol">✳</span><strong>No records yet</strong><p>Add your first crop, animal, or task to start building your farm log.</p><a class="text-link" href="#/crop-fields/new">Create your first record →</a></div>`}
      </section>
    </div>
    ${canEdit ? `
    <section class="dashboard-section quick-links-section">
      <div class="section-heading-row"><div><p class="eyebrow">SHORTCUTS</p><h2 class="section-title">Common tasks</h2></div></div>
      <div class="quick-links">
        <a href="#/financial-records/new"><span class="quick-icon green">↗</span><span><strong>Log a transaction</strong><small>Record income or spending</small></span><span class="quick-arrow">›</span></a>
        <a href="#/hive-inspections/new"><span class="quick-icon amber">⌕</span><span><strong>Inspect a hive</strong><small>Save a colony check-up</small></span><span class="quick-arrow">›</span></a>
        <a href="#/worker-leaves/new"><span class="quick-icon blue">◷</span><span><strong>Plan leave</strong><small>Manage team availability</small></span><span class="quick-arrow">›</span></a>
      </div>
    </section>
    ` : ""}
  `;
}
