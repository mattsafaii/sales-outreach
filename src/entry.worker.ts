import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { processDueRuns, markRepliedByEmail } from "./server/sequences";
import { tools } from "./tools";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401), and serves the tools.
const app = everyApp<Env>(async (request) => tanstackEntry.fetch(request), {
  tools,
});

export default {
  ...app,
  // The minute cron (cloudflare.config.ts): sequence steps that are due.
  async scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(processDueRuns());
  },
  // Inbound mail, when an address is routed here: a contact's reply ends
  // their active sequence runs. The sender is untrusted; it only matches.
  async email(message: ForwardableEmailMessage) {
    const from = message.headers.get("from") ?? message.from;
    const address = /<([^>]+)>/.exec(from)?.[1] ?? from;
    await markRepliedByEmail(address);
  },
};
