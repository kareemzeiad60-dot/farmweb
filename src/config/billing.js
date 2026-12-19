// Prices shown in the app (EGP, whole pounds). The amount actually charged is set by the server in
// supabase/functions/_shared/billing.mjs; tests/billing.test.js fails if the two differ.
const billingPrices = {
  monthly: { amount: 199, months: 1 },
  yearly: { amount: 1990, months: 12 },
};
const billingCurrencyLabel = "EGP";
