import { createFileRoute } from "@tanstack/react-router";
import { publicSlots } from "@/server/booking";

// Public (everyapp.config.ts): the free slots of one member's booking page.
// It answers with the page's display name, title, length, time zone and
// open times only.
export const Route = createFileRoute("/book/$slug/slots")({
  server: {
    handlers: {
      GET: async ({ params }: { params: { slug: string } }) => {
        const page = await publicSlots(params.slug);
        if (!page) return Response.json({ error: "not_found" }, { status: 404 });
        return Response.json(page, { headers: { "cache-control": "no-store" } });
      },
    },
  },
});
