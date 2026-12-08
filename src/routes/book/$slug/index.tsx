import { createFileRoute } from "@tanstack/react-router";
import { CalendarCheck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Spinner } from "@/client/components/ui/spinner";
import { Textarea } from "@/client/components/ui/textarea";

// Public (everyapp.config.ts): a visitor books time with a member. It reads
// and writes only through /book/:slug/slots and /book/:slug/reserve.
export const Route = createFileRoute("/book/$slug/")({
  head: () => ({ meta: [{ title: "Book a meeting" }] }),
  component: BookingPage,
});

interface PageData {
  displayName: string;
  title: string;
  duration: number;
  timezone: string;
  slots: string[];
}

function BookingPage() {
  const { slug } = Route.useParams();
  const [data, setData] = useState<PageData | null | "missing">(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [booked, setBooked] = useState<string | null>(null);
  const zone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  async function load() {
    const response = await fetch(`/book/${encodeURIComponent(slug)}/slots`);
    setData(response.ok ? ((await response.json()) as PageData) : "missing");
  }
  useEffect(() => {
    void load();
  }, [slug]);

  const days = useMemo(() => {
    if (!data || data === "missing") return [];
    const groups = new Map<string, string[]>();
    for (const slot of data.slots) {
      const day = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(new Date(slot));
      groups.set(day, [...(groups.get(day) ?? []), slot]);
    }
    return [...groups];
  }, [data]);

  async function book(event: React.FormEvent) {
    event.preventDefault();
    if (!picked) return;
    setPending(true);
    setError(null);
    const response = await fetch(`/book/${encodeURIComponent(slug)}/reserve`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ start: picked, name, email, note }),
    });
    setPending(false);
    if (response.status === 201) {
      setBooked(picked);
      return;
    }
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    setError(body?.message ?? "That didn't work. Try again.");
    if (response.status === 409) {
      setPicked(null);
      void load();
    }
  }

  const time = (iso: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(new Date(iso));
  const full = (iso: string) =>
    new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(iso));

  return (
    <div className="min-h-dvh overflow-y-auto">
      <main className="mx-auto w-full max-w-2xl space-y-8 px-4 py-10 md:py-16">
        {data === null ? (
          <div className="flex justify-center py-20"><Spinner /></div>
        ) : data === "missing" ? (
          <EmptyState title="This booking page isn't available" />
        ) : booked ? (
          <div data-testid="book-confirmed">
            <EmptyState icon={CalendarCheck} variant="card" title="You're booked" description={`${data.title} with ${data.displayName}, ${full(booked)}.`} />
          </div>
        ) : (
          <>
            <header className="space-y-1">
              <p className="text-sm text-muted-foreground">{data.displayName}</p>
              <h1 className="text-2xl font-semibold tracking-tight">{data.title}</h1>
              <p className="text-sm text-muted-foreground">{data.duration} minutes · times in {zone}</p>
            </header>
            {picked ? (
              <form onSubmit={book} className="space-y-4 rounded-lg border border-border bg-card p-4 md:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{full(picked)}</p>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setPicked(null)}>Change time</Button>
                </div>
                <FormRow label="Name" htmlFor="book-name">
                  <Input id="book-name" data-testid="book-name" required value={name} onChange={(e) => setName(e.target.value)} />
                </FormRow>
                <FormRow label="Email" htmlFor="book-email">
                  <Input id="book-email" data-testid="book-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </FormRow>
                <FormRow label="Note (optional)" htmlFor="book-note">
                  <Textarea id="book-note" data-testid="book-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
                </FormRow>
                <FormError message={error} />
                <Button type="submit" pending={pending} data-testid="book-submit">Book</Button>
              </form>
            ) : days.length === 0 ? (
              <EmptyState title="No open times in the next two weeks" />
            ) : (
              <div className="space-y-6">
                <FormError message={error} />
                {days.map(([day, slots]) => (
                  <section key={day} className="space-y-2">
                    <h2 className="text-sm font-medium">{day}</h2>
                    <div className="flex flex-wrap gap-2">
                      {slots.map((slot) => (
                        <Button key={slot} variant="outline" size="sm" data-testid="slot" onClick={() => setPicked(slot)}>
                          {time(slot)}
                        </Button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
