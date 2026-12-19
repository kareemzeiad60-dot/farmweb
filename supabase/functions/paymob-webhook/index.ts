// Paymob's "transaction processed" callback. Deploy with --no-verify-jwt (see supabase/config.toml).
import { webhookHandler } from "../_shared/handlers.mjs";
import { makeDb, readEnv } from "../_shared/db.ts";

Deno.serve(webhookHandler({ env: readEnv(), db: makeDb() }));
