import { GatewayRefusalError, sendEmail } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";

export type MailResult = { ok: true } | { ok: false; code: string };

/**
 * Sends one message through the Gateway's email capability. A refusal (no
 * sender set up, a spent budget) comes back as a code, never a throw.
 * `background` names the organization for work no member's request started.
 */
export async function sendMail(
  message: { to: string; subject: string; text: string; replyTo?: string },
  background?: { organizationId: string },
): Promise<MailResult> {
  try {
    await sendEmail({
      env,
      message: {
        to: message.to,
        subject: message.subject,
        text: message.text,
        ...(message.replyTo ? { replyTo: message.replyTo } : {}),
      },
      ...(background ? { for: { background: true, organizationId: background.organizationId } } : {}),
    });
    return { ok: true };
  } catch (error) {
    if (error instanceof GatewayRefusalError) return { ok: false, code: error.code };
    console.error("send failed", error);
    return { ok: false, code: "email_send_failed" };
  }
}

/** Words for a refusal code, shown where the mail would have gone. */
export function mailProblem(code: string): string {
  switch (code) {
    case "integration_not_configured":
      return "Email isn't set up on this workspace's Gateway yet.";
    case "email_budget_exhausted":
      return "Today's email allowance is used up.";
    default:
      return `The email couldn't be sent (${code}).`;
  }
}
