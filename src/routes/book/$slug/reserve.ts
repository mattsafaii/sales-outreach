import { createFileRoute } from "@tanstack/react-router";
import { reserve, reserveInput } from "@/server/booking";

// Public (everyapp.config.ts): a visitor books one open slot. The slot is
// checked against the page's rules and existing meetings before it is kept.
export const Route = createFileRoute("/book/$slug/reserve")({
  server: {
    handlers: {
      POST: async ({ request, params }: { request: Request; params: { slug: string } }) => {
        const body = await request.json().catch(() => null);
        const parsed = reserveInput.safeParse(body);
        if (!parsed.success) {
          return Response.json(
            { error: "invalid", message: parsed.error.issues[0]?.message ?? "Check the form." },
            { status: 400 },
          );
        }
        const result = await reserve(params.slug, parsed.data);
        if (!result.ok) {
          return Response.json({ error: "refused", message: result.message }, { status: result.status });
        }
        return Response.json({ start: result.start, end: result.end }, { status: 201 });
      },
    },
  },
});
