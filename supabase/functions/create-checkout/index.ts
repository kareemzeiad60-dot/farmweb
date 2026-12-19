// POST { farmId, period } -> { checkoutUrl }. Called by the app for a signed-in farm owner.
import { createCheckoutHandler } from "../_shared/handlers.mjs";
import { makeDb, readEnv } from "../_shared/db.ts";

Deno.serve(createCheckoutHandler({ env: readEnv(), db: makeDb() }));
