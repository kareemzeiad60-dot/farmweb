// Reminders page. (The bell in the top bar shows the count; the dashboard has no reminders card.)

function renderReminderItem(item) {
  const when = item.date ? `<small>${escapeHtml(formatDate(item.date))}</small>` : "";
  const canComplete = (item.kind === "task" || item.kind === "harvest") && canEditRecords();
  const complete = canComplete
    ? `<button class="reminder-complete" type="button" data-action="${item.kind === "task" ? "complete-task" : "complete-harvest"}" data-id="${escapeHtml(item.recordId)}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" /></svg><span>Mark complete</span></button>`
    : "";
  // the plan reminder is not a record (it opens Plan and billing), so there is nothing to delete
  const remove = canEditRecords() && item.kind !== "plan"
    ? `<button class="reminder-delete" type="button" data-action="delete-reminder" data-resource="${escapeHtml(item.resourceId)}" data-id="${escapeHtml(item.recordId)}" aria-label="Delete" title="Delete"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M7 7v4M9 7v4" /></svg></button>`
    : "";
  return `<li class="reminder-item reminder-${item.level}">
    <span class="reminder-dot" aria-hidden="true"></span>
    <a class="reminder-main" href="${reminderLink(item)}"><strong translate="no">${escapeHtml(item.name)}</strong>
      <span><span>${reminderKindLabels[item.kind]}</span> · <span>${reminderWhenText(item)}</span></span></a>
    ${when}
    <span class="reminder-actions">${complete}${remove}</span>
  </li>`;
}

function renderReminderGroup(title, items) {
  return items.length ? `<section class="reminder-group"><h3>${title}</h3><ul class="reminder-list">${items.map(renderReminderItem).join("")}</ul></section>` : "";
}

function renderRemindersPage() {
  const settings = reminderSettings();
  const items = collectReminders();
  const counts = reminderCounts(items);
  const supported = browserNotificationsSupported();
  const denied = supported && Notification.permission === "denied";
  const leadOptions = reminderLeadChoices.map((days) => `<option value="${days}" ${days === settings.leadDays ? "selected" : ""}>${pluralDays(days)}</option>`).join("");

  const summary = items.length
    ? `<p class="team-note">${counts.overdue ? `<span class="reminder-count reminder-overdue-text">${counts.overdue} <span>overdue</span></span> ` : ""}${counts.today ? `<span class="reminder-count">${counts.today} <span>due today</span></span> ` : ""}${counts.soon ? `<span class="reminder-count">${counts.soon} <span>coming up</span></span>` : ""}</p>`
    : `<div class="empty-state"><span class="empty-symbol">✓</span><h2>You are all caught up</h2><p>Nothing is overdue or due soon. Task due dates, equipment services, warranties, expected harvests and planting seasons appear here.</p></div>`;

  return `<div class="page-heading"><div><p class="eyebrow">FARM WORKSPACE</p><h1>Reminders</h1>
      <p class="page-subtitle">What is overdue or coming up in ${escapeHtml(currentFarmName)}.</p></div></div>
    <section class="panel-card team-card">
      ${summary}
      ${renderReminderGroup("Overdue", items.filter((item) => item.level === "overdue"))}
      ${renderReminderGroup("Due today", items.filter((item) => item.level === "today"))}
      ${renderReminderGroup("Coming up", items.filter((item) => item.level === "soon"))}
    </section>
    <section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">SETTINGS</p><h2>How you are reminded</h2></div></div>
      <div class="form-field"><label for="reminder-lead">Look ahead</label><select id="reminder-lead" class="team-select">${leadOptions}</select></div>
      <label class="check-field" for="reminder-browser"><input id="reminder-browser" type="checkbox" ${settings.browser && !denied ? "checked" : ""} ${supported && !denied ? "" : "disabled"}> <span>Show a notification on this device</span></label>
      <p class="team-note">${!supported ? "This browser does not support notifications."
        : denied ? "Notifications are blocked for this site. Allow them in the browser's site settings."
        : "You get one summary a day while Fieldwise is open. Reminders also show here and on the dashboard."}</p>
    </section>`;
}
