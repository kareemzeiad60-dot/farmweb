// Plan and billing page: the current plan, the prices, the pay buttons and the payment history.

const billingStatusLabels = { paid: "Paid", pending: "Waiting", failed: "Failed" };

function renderPlanStatus() {
  const end = planEndDate();
  const left = planDaysLeft();
  if (planHas("cloudSync") && !end) {
    return `<h2>Paid plan</h2><p class="team-note">This farm has a paid plan with no end date. Your records sync to your account.</p>`;
  }
  if (planHas("cloudSync")) {
    return `<h2>Paid plan</h2><p class="team-note"><span>Your paid plan runs until</span> <span>${escapeHtml(formatDate(end.slice(0, 10)))}</span> <span>(${pluralDays(Math.max(left, 0))} left).</span></p>
      ${left <= 14 ? '<p class="team-note billing-warning">Paid periods do not renew by themselves. Pay again before the end date to keep syncing.</p>' : ""}`;
  }
  const ended = currentFarmPlanExpiresAt && Date.parse(currentFarmPlanExpiresAt) <= Date.now();
  return `<h2>Free plan</h2><p class="team-note">${ended
    ? `<span>Your paid plan ended on</span> <span>${escapeHtml(formatDate(currentFarmPlanExpiresAt.slice(0, 10)))}.</span> <span>The records stay in this browser and in your account; new changes are saved in this browser only.</span>`
    : "Your records are saved in this browser only. A paid plan syncs them to your account and adds teams and cloud backup copies."}</p>`;
}

function renderPriceCard(period) {
  const price = billingPrices[period];
  const paid = planHas("cloudSync");
  const save = period === "yearly" ? billingPrices.monthly.amount * 12 - price.amount : 0;
  const forever = paid && !planEndDate();
  return `<div class="price-card">
    <p class="eyebrow">${period === "yearly" ? "YEARLY" : "MONTHLY"}</p>
    <p class="price-amount"><strong>${escapeHtml(formatPrice(price.amount))}</strong> <small>${period === "yearly" ? "per year" : "per month"}</small></p>
    ${save > 0 ? `<p class="team-note">Save ${escapeHtml(formatPrice(save))} compared with paying monthly.</p>` : '<p class="team-note">Pay for one month at a time.</p>'}
    <button class="button button-green" type="button" data-action="pay-plan" data-period="${period}" ${currentRole === "owner" && !forever ? "" : "disabled"}>${paid ? (period === "yearly" ? "Add 1 year" : "Add 1 month") : (period === "yearly" ? "Pay for 1 year" : "Pay for 1 month")}</button>
  </div>`;
}

function renderBillingPage() {
  const heading = `<div class="page-heading"><div><p class="eyebrow">ACCOUNT</p><h1>Plan and billing</h1>
    <p class="page-subtitle">${escapeHtml(currentFarmName)}</p></div></div>`;
  if (!isSupabaseMode || !currentFarmId) {
    return `${heading}<section class="panel-card empty-state"><span class="empty-symbol">!</span><h2>Sign in to choose a plan</h2>
      <p>A plan belongs to a farm in your account. Sign in and open your farm to upgrade.</p></section>`;
  }

  const rows = billingState.payments.map((payment) => `<tr>
      <td>${escapeHtml(formatDate(String(payment.paid_at || payment.created_at).slice(0, 10)))}</td>
      <td>${payment.period === "yearly" ? "1 year" : "1 month"}</td>
      <td>${escapeHtml(formatPrice(payment.amount_cents / 100))}</td>
      <td><span class="status-pill">${billingStatusLabels[payment.status] || payment.status}</span></td></tr>`).join("");
  const history = !canManageTeam() ? "" : `<section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">HISTORY</p><h2>Payments</h2></div></div>
      ${billingState.error ? `<p class="team-note" role="alert">${escapeHtml(billingState.error)}</p>`
        : billingState.status !== "ready" ? '<p class="team-note" role="status">Loading payments…</p>'
        : rows ? `<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">Date</th><th scope="col">Period</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead><tbody>${rows}</tbody></table></div>`
        : '<p class="team-note">No payments yet.</p>'}
    </section>`;

  return `${heading}
    ${billingState.confirming ? '<p class="team-note billing-warning" role="status">Checking your payment… this can take a few seconds.</p>' : ""}
    <section class="panel-card team-card">${renderPlanStatus()}
      <ul class="plan-list"><li>Your records saved to your account and available on every device</li><li>Teams: invite managers, workers and viewers</li><li>Cloud backup copies</li></ul>
    </section>
    <section class="panel-card team-card">
      <div class="card-heading"><div><p class="eyebrow">PRICES</p><h2>${planHas("cloudSync") ? "Extend your paid plan" : "Upgrade this farm"}</h2></div></div>
      <div class="price-grid">${renderPriceCard("monthly")}${renderPriceCard("yearly")}</div>
      ${currentRole === "owner" ? "" : '<p class="team-note">Only the farm owner can pay for the plan.</p>'}
      <p class="team-note">Payment is made on Paymob's secure page with a card or a mobile wallet. Fieldwise never sees your card number. Paid periods do not renew by themselves.</p>
    </section>
    ${history}`;
}
