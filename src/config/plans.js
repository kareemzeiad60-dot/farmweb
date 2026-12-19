// What each plan includes. Where a farm's records are kept follows from this:
//   free: records stay in this browser (a signed-in account only identifies the person),
//   pro:  records are saved to the account (cloud sync), shared with a team, and can have cloud backups.
// Paid plans are not sold yet; farms.plan is set in the database (see supabase/migrations/007_farm_plans.sql)
// and will be set by the payment system later.
const planFeatures = {
  free: { cloudSync: false, team: false, cloudBackups: false },
  pro: { cloudSync: true, team: true, cloudBackups: true },
};

// A farm with no plan column (migration 007 not run yet) keeps working as before: cloud.
function normalizeFarmPlan(farm, planColumnExists = true) {
  if (!planColumnExists) return "pro";
  if (farm?.plan === "pro") {
    // A paid period that has ended: the farm is free again (the database does the same in farm_has_paid_plan)
    return farm.plan_expires_at && Date.parse(farm.plan_expires_at) <= Date.now() ? "free" : "pro";
  }
  return "free";
}

function planHas(feature, plan = currentFarmPlan) {
  return Boolean((planFeatures[plan] || planFeatures.free)[feature]);
}

// Records are saved to the account only for a signed-in farm on a plan with cloud sync.
function farmSyncsToCloud() {
  return isSupabaseMode && Boolean(currentFarmId) && planHas("cloudSync");
}

// Signed in, but this farm's records stay in this browser.
function farmKeepsDataInBrowser() {
  return isSupabaseMode && Boolean(currentFarmId) && !planHas("cloudSync");
}

const plansPageHref = "index.html#plans";

// Where "see plans" and "upgrade" lead: the billing page when signed in, otherwise the public plans.
function upgradeHref() {
  return isSupabaseMode ? "#/billing" : plansPageHref;
}
