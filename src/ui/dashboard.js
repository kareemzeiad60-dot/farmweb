// Dashboard page.

// Figures for the top of the dashboard, worked out from the records.
function dashboardFigures(today = localIsoDate()) {
  const months = [];
  for (let back = 5; back >= 0; back -= 1) {
    const date = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1));
    months.push({ key: date.toISOString().slice(0, 7), date, income: 0, expense: 0 });
  }
  for (const record of store["financial-records"]) {
    const month = months.find((item) => item.key === String(record.date || "").slice(0, 7));
    if (month) month[record.type === "Expense" ? "expense" : "income"] += Number(record.amount) || 0;
  }
  const open = store.tasks.filter((task) => task.status !== "Complete");
  return {
    months,
    current: months[months.length - 1],
    open: open.length,
    overdue: open.filter((task) => task.dueDate && task.dueDate < today).length,
    progress: open.filter((task) => task.status === "In progress").length,
    done: store.tasks.length - open.length,
    crops: store.crops.filter((crop) => crop.status !== "Harvested").length,
    animals: store.animals.length,
  };
}

// Same card as the summary on the list pages: icon box, label, big number, short description.
function renderStatLink(classes, href, tone, icon, label, value, note) {
  return `<a class="record-stat-card ${classes}" href="${href}"><span class="record-stat-icon ${tone}" aria-hidden="true">${icon}</span>
    <span class="record-stat-copy"><span class="record-stat-label">${label}</span><strong translate="no">${escapeHtml(value)}</strong><span class="record-stat-description">${note}</span></span></a>`;
}

function renderKpi(href, label, value, note, tone = "") {
  const icons = {
    "#/financial-records": ["active", '<path d="M5 19 19 5M9 5h10v10"/>'],
    "#/tasks": ["attention", '<path d="M12 3 2.8 19h18.4L12 3Z"/><path d="M12 9v4m0 3h.01"/>'],
    "#/crops": ["active", '<path d="m5 12 4 4L19 6"/>'],
    "#/animals": ["total", '<path d="M4 5.5h16v13H4z"/><path d="M8 9h8M8 13h8"/>'],
  };
  const [iconTone, path] = icons[href];
  return renderStatLink(`dash-kpi ${tone}`, href, iconTone, `<svg viewBox="0 0 24 24">${path}</svg>`, label, value, note);
}

function renderDashboardFigures() {
  const data = dashboardFigures();
  const money = (value) => `${Math.round(value).toLocaleString(uiLocale())} ${farmProfile.currency}`;
  const net = data.current.income - data.current.expense;
  const top = Math.max(1, ...data.months.flatMap((month) => [month.income, month.expense]));
  const monthName = new Intl.DateTimeFormat(uiLocale(), { month: "short", timeZone: "UTC" });
  const bar = (kind, value) => `<span class="dash-bar ${kind}" style="height:${Math.round((value / top) * 100)}%" title="${escapeHtml(money(value))}"></span>`;
  const total = Math.max(1, store.tasks.length);
  const rows = [["Not started", data.open - data.progress, "idle"], ["In progress", data.progress, "busy"], ["Complete", data.done, "done"]];
  return `
    <section class="record-stats-grid dash-kpis">
      ${renderKpi("#/financial-records", "Net this month", money(net), "Income minus expenses", net < 0 ? "bad" : "good")}
      ${renderKpi("#/tasks", "Open tasks", String(data.open), data.overdue ? `<span translate="no">${data.overdue}</span> <span>overdue</span>` : "Nothing overdue", data.overdue ? "bad" : "")}
      ${renderKpi("#/crops", "Active crops", String(data.crops), "Not yet harvested")}
      ${renderKpi("#/animals", "Animals", String(data.animals), "Registered livestock")}
    </section>
    <div class="dash-charts">
      <section class="panel-card dash-card" aria-label="Income and expenses">
        <div class="dash-head"><h2>Income and expenses</h2><p class="dash-legend"><span class="key income">Income</span><span class="key expense">Expenses</span></p></div>
        <div class="dash-chart">${data.months.map((month) => `<div class="dash-month"><div class="dash-bars">${bar("income", month.income)}${bar("expense", month.expense)}</div><small translate="no">${escapeHtml(monthName.format(month.date))}</small></div>`).join("")}</div>
      </section>
      <section class="panel-card dash-card">
        <div class="dash-head"><h2>Task progress</h2></div>
        ${rows.map(([label, count, kind]) => `<div class="dash-progress"><span>${label}</span><b translate="no">${count}</b><i><em class="${kind}" style="width:${Math.round((count / total) * 100)}%"></em></i></div>`).join("")}
      </section>
    </div>`;
}

// Farm summary: what the farm holds, one number per part, each opening its list.
function renderFarmSummary() {
  const cards = [
    ["crop-fields", "Crop fields", "Areas under cultivation"], ["planting-seasons", "Planting Seasons", "Sowing periods"],
    ["bee-hives", "Beehives", "Apiary locations"], ["equipment", "Equipment", "Machines and implements"], ["farm-workers", "Farm Workers", "People on the farm"],
  ];
  return `<section class="dash-summary" aria-label="Farm summary"><h2 class="section-title">Farm summary</h2><div class="record-stats-grid dash-counts">${cards.map(([id, label, note]) =>
    renderStatLink("dash-count", `#/${id}`, "total", navigationIcon(id), label, String(store[id].length), note)).join("")}</div></section>`;
}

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
    ${renderDashboardFigures()}
    ${renderFarmSummary()}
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
