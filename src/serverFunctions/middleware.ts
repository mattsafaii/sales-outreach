import { createMiddleware } from "@tanstack/react-start";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import { rememberMember } from "@/server/actor";

/** The signed-in member, recorded on first sight. Every server function runs behind it. */
export const memberMiddleware = createMiddleware({ type: "function" })
  .middleware([ensureUserMiddleware])
  .server(async ({ next, context }) => {
    await rememberMember(context.user);
    return next();
  });
