import { createFileRoute } from "@tanstack/react-router";
import { unsubscribe } from "@/server/contacts";

// Public (everyapp.config.ts): the unsubscribe link's confirmation. The
// token in the link is the only key; an unknown one is a 404.
export const Route = createFileRoute("/u/$token/confirm")({
  server: {
    handlers: {
      POST: async ({ params }: { params: { token: string } }) => {
        const contact = await unsubscribe(params.token);
        if (!contact) return Response.json({ error: "not_found" }, { status: 404 });
        return Response.json({ unsubscribed: true });
      },
    },
  },
});
