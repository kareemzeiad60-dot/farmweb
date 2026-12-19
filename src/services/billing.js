// Paying for a farm's paid plan. The card or wallet payment happens on Paymob's page: the app asks the
// create-checkout function for a payment link, opens it, and when the person comes back it waits for the
// paymob-webhook function to mark the farm paid (see supabase/functions and migration 008).

let billingState = { farmId: null, status: "idle", payments: [], error: "", confirming: false };
let billingPollTimer = null;

const billingErrorMessages = {
  not_configured: "Payments are not set up yet. Please try again later.",
  owner_only: "Only the farm owner can pay for the plan.",
  already_paid: "This farm already has a paid plan with no end date.",
  provider_error: "The payment service could not start the payment. Please try again.",
  not_signed_in: "Sign in again to pay.",
};

function formatPrice(amount) {
  return `${amount.toLocaleString(uiLocale())} ${billingCurrencyLabel}`;
}

// The paid period ends on this day, or null when the plan has no end date or the farm is free.
function planEndDate() {
  return planHas("cloudSync") && currentFarmPlanExpiresAt ? currentFarmPlanExpiresAt : null;
}

function planDaysLeft() {
  const end = planEndDate();
  return end ? Math.ceil((Date.parse(end) - Date.now()) / 864e5) : null;
}

// Starting a payment needs the owner, a signed-in account and the deployed create-checkout function.
async function startCheckout(period) {
  if (!isSupabaseMode || !currentFarmId || !sb) {
    showToast("Sign in to pay for the plan.");
    return;
  }
  if (currentRole !== "owner") {
    showToast(billingErrorMessages.owner_only);
    return;
  }
  const { data, error } = await sb.functions.invoke("create-checkout", { body: { farmId: currentFarmId, period } });
  if (error || !data?.checkoutUrl) {
    let code = "";
    try {
      code = (await error?.context?.json?.())?.error || "";
    } catch (parseError) {
      // the answer was not JSON: show the general message
    }
    console.error("Could not start the payment.", error);
    showToast(billingErrorMessages[code] || "Payments are not available right now. Please try again later.");
    return;
  }
  openCheckout(data.checkoutUrl);
}

function openCheckout(url) {
  window.location.assign(url);
}

async function loadBillingPayments() {
  const farmId = currentFarmId;
  if (!isSupabaseMode || !farmId || !canManageTeam()) {
    billingState = { ...billingState, farmId, status: "ready", payments: [], error: "" };
    return;
  }
  if (billingState.farmId !== farmId) billingState = { farmId, status: "loading", payments: [], error: "", confirming: billingState.confirming };
  const { data, error } = await sb.from("farm_payments").select("id, period, amount_cents, currency, status, created_at, paid_at")
    .eq("farm_id", farmId).order("created_at", { ascending: false }).limit(20);
  if (currentFarmId !== farmId) return;
  billingState = {
    ...billingState, farmId, status: "ready", payments: data || [],
    error: error ? (isMissingTableError(error) ? "Billing is not set up in the database yet. Run supabase/migrations/008_billing.sql in the Supabase SQL editor." : error.message || "Payments could not be read.") : "",
  };
  if (getRoute().page === "billing") render();
}

// Re-reads the farm's plan from the database. When the farm has just become paid, its records are loaded from the
// account and the person is offered to upload the ones that were only in this browser.
async function refreshFarmPlan() {
  const list = await fetchFarms();
  const farm = list.find((item) => item.id === currentFarmId);
  if (!farm) return false;
  farms = list;
  const wasCloud = planHas("cloudSync");
  const changed = normalizeFarmPlan(farm, farmPlanColumnExists) !== currentFarmPlan || (farm.plan_expires_at || null) !== currentFarmPlanExpiresAt;
  if (!changed) return false;
  const browserStore = store;
  await loadFarmRecords(farm);
  if (!wasCloud && planHas("cloudSync")) {
    showToast("Your paid plan is active. Your records now sync to your account.");
    await offerBrowserUpload(browserStore);
  }
  billingState = { ...billingState, farmId: null };
  render();
  return true;
}

async function offerBrowserUpload(browserStore) {
  const total = countBackupRecords(browserStore);
  if (!total) return;
  if (!window.confirm(`Upload the ${total} record(s) kept in this browser to your account? Records with the same id are replaced by the browser's copy.`)) return;
  await importWorkspacePayload({ format: "fieldwise-workspace", version: 1, records: browserStore }, "Your records are now saved to your account.");
}

// The person comes back from Paymob to app.html?payment=return. The webhook may arrive a few seconds later.
function handlePaymentReturn() {
  if (new URLSearchParams(window.location.search).get("payment") !== "return") return;
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.hash || "#/billing"}`);
  billingState = { ...billingState, confirming: true };
  let tries = 0;
  window.clearTimeout(billingPollTimer);
  const poll = async () => {
    tries += 1;
    let changed = false;
    try {
      changed = Boolean(currentFarmId) && await refreshFarmPlan();
    } catch (error) {
      console.error("Could not check the payment.", error);
    }
    if (changed || tries >= 15) {
      billingState = { ...billingState, confirming: false, farmId: null };
      if (!changed) showToast("We have not received the payment confirmation yet. It can take a few minutes; the plan updates by itself.");
      if (getRoute().page === "billing") render();
      return;
    }
    billingPollTimer = window.setTimeout(poll, 3000);
  };
  billingPollTimer = window.setTimeout(poll, 1500);
}
