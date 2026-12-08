import { createFileRoute } from "@tanstack/react-router";
import { MailX } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { Button } from "@/client/components/ui/button";

// Public (everyapp.config.ts): the unsubscribe link in sequence emails. The
// page asks first, so a mail scanner opening the link changes nothing.
export const Route = createFileRoute("/u/$token/")({
  head: () => ({ meta: [{ title: "Unsubscribe" }] }),
  component: Unsubscribe,
});

function Unsubscribe() {
  const { token } = Route.useParams();
  const [state, setState] = useState<"ask" | "pending" | "done" | "missing">("ask");

  async function confirm() {
    setState("pending");
    const response = await fetch(`/u/${encodeURIComponent(token)}/confirm`, { method: "POST" });
    setState(response.ok ? "done" : "missing");
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-16">
      {state === "done" ? (
        <div data-testid="unsubscribed">
          <EmptyState icon={MailX} variant="card" title="You're unsubscribed" description="You won't get these emails again." />
        </div>
      ) : state === "missing" ? (
        <EmptyState kind="error" variant="card" title="This link doesn't work" />
      ) : (
        <EmptyState
          icon={MailX}
          variant="card"
          title="Stop these emails?"
          action={
            <Button data-testid="unsubscribe-confirm" pending={state === "pending"} onClick={confirm}>
              Unsubscribe
            </Button>
          }
        />
      )}
    </main>
  );
}
