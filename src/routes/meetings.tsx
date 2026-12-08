import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { errorMessage, formatDateTime } from "@/client/lib/format";
import { cancelMeeting, getMeetingsPage, saveBooking } from "@/serverFunctions/meetings";

export const Route = createFileRoute("/meetings")({
  loader: () => getMeetingsPage(),
  head: () => ({ meta: [{ title: "Meetings" }] }),
  component: Meetings,
});

type Data = Awaited<ReturnType<typeof getMeetingsPage>>;
type Meeting = Data["upcoming"][number];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function Meetings() {
  const { page, upcoming, past } = Route.useLoaderData();
  const router = useRouter();
  const [cancelling, setCancelling] = useState<Meeting | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Page>
      <PageHeader title="Meetings" />
      <BookingSettings page={page} />

      <MeetingTable title="Upcoming" meetings={upcoming} timezone={page.timezone} onCancel={setCancelling} empty="No upcoming meetings." />
      {past.length ? <MeetingTable title="Past and cancelled" meetings={past} timezone={page.timezone} empty="" /> : null}

      {cancelling ? (
        <ConfirmDialog
          title={`Cancel the meeting with ${cancelling.name}?`}
          confirmLabel="Cancel meeting"
          destructive
          pending={pending}
          onClose={() => setCancelling(null)}
          onConfirm={async () => {
            setPending(true);
            try {
              await cancelMeeting({ data: { id: cancelling.id } });
              setCancelling(null);
              await router.invalidate();
            } catch (cause) {
              setError(errorMessage(cause));
            } finally {
              setPending(false);
            }
          }}
        >
          {error ?? `${cancelling.email} is emailed that it's off.`}
        </ConfirmDialog>
      ) : null}
    </Page>
  );
}

function MeetingTable({
  title,
  meetings,
  timezone,
  onCancel,
  empty,
}: {
  title: string;
  meetings: Meeting[];
  timezone: string;
  onCancel?: (m: Meeting) => void;
  empty: string;
}) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {meetings.length === 0 ? (
        <EmptyState title={empty} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>With</TableHead>
                <TableHead>Meeting</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {meetings.map((m) => (
                <TableRow key={m.id} data-testid="meeting-row">
                  <TableCell className="whitespace-nowrap">{formatDateTime(m.startsAt, timezone)}</TableCell>
                  <TableCell>
                    <div className="font-medium">{m.name}</div>
                    <div className="text-xs text-muted-foreground">{m.email}</div>
                  </TableCell>
                  <TableCell>{m.title}</TableCell>
                  <TableCell className="max-w-64 truncate text-muted-foreground">{m.note}</TableCell>
                  <TableCell className="text-right">
                    {m.status === "cancelled" ? (
                      <Badge variant="secondary">Cancelled</Badge>
                    ) : onCancel ? (
                      <Button variant="ghost" size="sm" data-testid="meeting-cancel" onClick={() => onCancel(m)}>Cancel</Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

function BookingSettings({ page }: { page: Data["page"] }) {
  const router = useRouter();
  const [form, setForm] = useState({
    enabled: page.enabled,
    slug: page.slug,
    displayName: page.displayName,
    title: page.title,
    duration: String(page.duration),
    timezone: page.timezone,
    noticeHours: String(page.noticeHours),
  });
  const [days, setDays] = useState(() =>
    DAYS.map((_, day) => {
      const window = page.availability.find((w) => w.day === day);
      return { on: Boolean(window), start: window?.start ?? "09:00", end: window?.end ?? "17:00" };
    }),
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(page.saved ? page.slug : null);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((prev) => ({ ...prev, [key]: e.target.value }));
  const link = typeof window === "undefined" ? `/book/${saved}` : `${window.location.origin}/book/${saved}`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const result = await saveBooking({
        data: {
          enabled: form.enabled,
          slug: form.slug,
          displayName: form.displayName,
          title: form.title,
          duration: Number(form.duration) as 15 | 30 | 60,
          timezone: form.timezone,
          noticeHours: Number(form.noticeHours) || 0,
          availability: days.flatMap((d, day) => (d.on ? [{ day, start: d.start, end: d.end }] : [])),
        },
      });
      setSaved(result.slug);
      await router.invalidate();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Booking page</h2>
        {saved && page.enabled ? (
          <a data-testid="booking-link" href={`/book/${saved}`} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">
            {link}
          </a>
        ) : null}
      </div>
      <form onSubmit={save} className="grid gap-4">
        <div className="flex items-center gap-2">
          <Checkbox id="booking-enabled" data-testid="booking-enabled" checked={form.enabled} onCheckedChange={(checked) => setForm((prev) => ({ ...prev, enabled: Boolean(checked) }))} />
          <Label htmlFor="booking-enabled">Anyone with the link can book time with me</Label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <FormRow label="Link" htmlFor="booking-slug">
            <Input id="booking-slug" data-testid="booking-slug" value={form.slug} onChange={set("slug")} />
          </FormRow>
          <FormRow label="Your name on the page" htmlFor="booking-name">
            <Input id="booking-name" data-testid="booking-name" value={form.displayName} onChange={set("displayName")} />
          </FormRow>
          <FormRow label="Meeting title" htmlFor="booking-title">
            <Input id="booking-title" data-testid="booking-title" value={form.title} onChange={set("title")} />
          </FormRow>
          <FormRow label="Length" htmlFor="booking-duration">
            <NativeSelect id="booking-duration" data-testid="booking-duration" value={form.duration} onChange={set("duration")} className="w-full">
              <NativeSelectOption value="15">15 minutes</NativeSelectOption>
              <NativeSelectOption value="30">30 minutes</NativeSelectOption>
              <NativeSelectOption value="60">60 minutes</NativeSelectOption>
            </NativeSelect>
          </FormRow>
          <FormRow label="Time zone" htmlFor="booking-timezone">
            <Input id="booking-timezone" data-testid="booking-timezone" placeholder="Europe/Berlin" value={form.timezone} onChange={set("timezone")} />
          </FormRow>
          <FormRow label="Minimum notice (hours)" htmlFor="booking-notice">
            <Input id="booking-notice" data-testid="booking-notice" inputMode="numeric" value={form.noticeHours} onChange={set("noticeHours")} />
          </FormRow>
        </div>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Weekly hours</legend>
          {DAYS.map((name, day) => (
            <div key={name} className="flex flex-wrap items-center gap-2 text-sm">
              <Checkbox
                id={`day-${day}`}
                aria-label={name}
                checked={days[day]!.on}
                onCheckedChange={(checked) => setDays((prev) => prev.map((d, i) => (i === day ? { ...d, on: Boolean(checked) } : d)))}
              />
              <Label htmlFor={`day-${day}`} className="w-24">{name}</Label>
              <Input type="time" aria-label={`${name} from`} className="w-32" disabled={!days[day]!.on} value={days[day]!.start} onChange={(e) => setDays((prev) => prev.map((d, i) => (i === day ? { ...d, start: e.target.value } : d)))} />
              <span className="text-muted-foreground">to</span>
              <Input type="time" aria-label={`${name} until`} className="w-32" disabled={!days[day]!.on} value={days[day]!.end} onChange={(e) => setDays((prev) => prev.map((d, i) => (i === day ? { ...d, end: e.target.value } : d)))} />
            </div>
          ))}
        </fieldset>
        <FormError message={error} />
        <div>
          <Button type="submit" pending={pending} data-testid="booking-save">Save</Button>
        </div>
      </form>
    </section>
  );
}
