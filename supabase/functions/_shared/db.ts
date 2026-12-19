// The database calls of the billing functions, made with the service role (it never reaches the browser).
import { createClient } from "npm:@supabase/supabase-js@2";

export function makeDb() {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message); };
  return {
    async getUser(token: string) {
      const { data, error } = await admin.auth.getUser(token);
      return error ? null : data.user;
    },
    async isFarmOwner(userId: string, farmId: string) {
      const { data, error } = await admin.from("farm_members").select("role").eq("farm_id", farmId).eq("user_id", userId).maybeSingle();
      fail(error);
      return data?.role === "owner";
    },
    async getFarm(farmId: string) {
      const { data, error } = await admin.from("farms").select("id, name, plan, plan_expires_at").eq("id", farmId).maybeSingle();
      fail(error);
      return data;
    },
    async insertPayment(row: Record<string, unknown>) {
      const { data, error } = await admin.from("farm_payments").insert(row).select("id").single();
      fail(error);
      return data!;
    },
    async getPayment(id: string) {
      const { data, error } = await admin.from("farm_payments").select("id, farm_id, status, amount_cents, currency").eq("id", id).maybeSingle();
      fail(error);
      return data;
    },
    async markPaymentFailed(id: string) {
      const { error } = await admin.from("farm_payments").update({ status: "failed" }).eq("id", id).eq("status", "pending");
      fail(error);
    },
    async applyPayment(id: string, transactionId: string) {
      const { error } = await admin.rpc("apply_farm_payment", { p_payment: id, p_txn: transactionId });
      fail(error);
    },
  };
}

export function readEnv() {
  const names = ["PAYMOB_SECRET_KEY", "PAYMOB_PUBLIC_KEY", "PAYMOB_HMAC_SECRET", "PAYMOB_INTEGRATION_IDS", "PAYMOB_BASE_URL", "APP_URL", "SUPABASE_URL"];
  const env: Record<string, string> = {};
  for (const name of names) env[name] = Deno.env.get(name) || "";
  env.FUNCTIONS_URL = Deno.env.get("FUNCTIONS_URL") || `${env.SUPABASE_URL}/functions/v1`;
  return env;
}
