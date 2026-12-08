import { and, desc, eq, gte, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bookingPages, contacts, meetings, members, type AvailabilityWindow } from "@/db/schema";
import { Forbidden, Invalid, newId, type Actor } from "./actor";
import { findByEmail, unsubscribeToken } from "./contacts";
import { sendMail } from "./mail";
import { BOOKING_DAYS_AHEAD, isValidTimeZone, openSlots } from "./slots";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM");

export const bookingInput = z.object({
  enabled: z.boolean(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/, "Use 3 to 40 lowercase letters, numbers or dashes"),
  displayName: z.string().trim().min(1, "Name is required").max(100),
  title: z.string().trim().min(1, "Title is required").max(150),
  duration: z.union([z.literal(15), z.literal(30), z.literal(60)]),
  timezone: z.string().trim().refine(isValidTimeZone, "Unknown time zone"),
  noticeHours: z.number().int().min(0).max(24 * 30),
  availability: z
    .array(z.object({ day: z.number().int().min(0).max(6), start: time, end: time }))
    .max(21)
    .refine((windows) => windows.every((w) => w.start < w.end), "Each window must end after it starts"),
});

export const reserveInput = z.object({
  start: z.string().datetime(),
  name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address")),
  note: z.string().trim().max(1000).default(""),
});

const WEEKDAYS: AvailabilityWindow[] = [1, 2, 3, 4, 5].map((day) => ({ day, start: "09:00", end: "17:00" }));

function defaultSlug(email: string) {
  const local = email.split("@")[0]!.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return (local.length >= 3 ? local : `${local}-meet`).slice(0, 40);
}

export async function getMyBooking(actor: Actor) {
  const [page] = await db.select().from(bookingPages).where(eq(bookingPages.userId, actor.id));
  if (page) return { ...page, saved: true };
  return {
    userId: actor.id,
    orgId: actor.orgId,
    slug: defaultSlug(actor.email),
    enabled: false,
    displayName: actor.email.split("@")[0]!,
    title: "Meeting",
    duration: 30,
    timezone: "UTC",
    noticeHours: 4,
    availability: WEEKDAYS,
    saved: false,
  };
}

export async function saveBooking(actor: Actor, input: z.infer<typeof bookingInput>) {
  const [taken] = await db
    .select({ userId: bookingPages.userId })
    .from(bookingPages)
    .where(eq(bookingPages.slug, input.slug));
  if (taken && taken.userId !== actor.id) throw new Invalid("That link is taken. Pick another.");
  await db
    .insert(bookingPages)
    .values({ userId: actor.id, orgId: actor.orgId, ...input })
    .onConflictDoUpdate({ target: bookingPages.userId, set: input });
  return { slug: input.slug };
}

async function livePage(slug: string) {
  const [page] = await db
    .select()
    .from(bookingPages)
    .where(and(eq(bookingPages.slug, slug.toLowerCase()), eq(bookingPages.enabled, true)));
  return page ?? null;
}

async function busy(hostId: string, now: number) {
  const rows = await db
    .select({ startsAt: meetings.startsAt, endsAt: meetings.endsAt })
    .from(meetings)
    .where(
      and(
        eq(meetings.hostId, hostId),
        eq(meetings.status, "booked"),
        gte(meetings.endsAt, new Date(now).toISOString()),
        lt(meetings.startsAt, new Date(now + (BOOKING_DAYS_AHEAD + 2) * 86400000).toISOString()),
      ),
    );
  return rows.map((row) => ({ start: Date.parse(row.startsAt), end: Date.parse(row.endsAt) }));
}

/** What the public page shows: the host's chosen name, the title and free slots. Nothing else. */
export async function publicSlots(slug: string) {
  const page = await livePage(slug);
  if (!page) return null;
  const now = Date.now();
  return {
    displayName: page.displayName,
    title: page.title,
    duration: page.duration,
    timezone: page.timezone,
    slots: openSlots(page, now, await busy(page.userId, now)),
  };
}

export type ReserveResult =
  | { ok: true; start: string; end: string }
  | { ok: false; status: 404 | 409; message: string };

export async function reserve(slug: string, input: z.infer<typeof reserveInput>): Promise<ReserveResult> {
  const page = await livePage(slug);
  if (!page) return { ok: false, status: 404, message: "This booking page isn't available." };
  const now = Date.now();
  const start = new Date(input.start).toISOString();
  if (!openSlots(page, now, await busy(page.userId, now)).includes(start)) {
    return { ok: false, status: 409, message: "That time is no longer available. Pick another." };
  }
  const end = new Date(Date.parse(start) + page.duration * 60000).toISOString();

  let contact = await findByEmail(page.orgId, input.email);
  if (!contact) {
    const [first, ...rest] = input.name.split(/\s+/);
    await db
      .insert(contacts)
      .values({
        id: newId(),
        orgId: page.orgId,
        ownerId: page.userId,
        firstName: first ?? input.name,
        lastName: rest.join(" "),
        email: input.email,
        unsubscribeToken: unsubscribeToken(),
      })
      .onConflictDoNothing();
    contact = await findByEmail(page.orgId, input.email);
  }
  if (!contact) return { ok: false, status: 409, message: "Please try again." };

  const id = newId();
  try {
    await db.insert(meetings).values({
      id,
      orgId: page.orgId,
      hostId: page.userId,
      contactId: contact.id,
      title: page.title,
      startsAt: start,
      endsAt: end,
      name: input.name,
      email: input.email,
      note: input.note,
    });
  } catch (error) {
    if (String((error as { cause?: unknown })?.cause ?? error).includes("UNIQUE")) {
      return { ok: false, status: 409, message: "That time is no longer available. Pick another." };
    }
    throw error;
  }

  const [host] = await db.select({ email: members.email }).from(members).where(eq(members.id, page.userId));
  const when = describeTime(start, page.timezone, page.duration);
  const background = { organizationId: page.orgId };
  await Promise.all([
    sendMail(
      {
        to: input.email,
        subject: `Confirmed: ${page.title} with ${page.displayName}`,
        text: `Hi ${input.name},\n\nYou're booked for ${page.title} with ${page.displayName} on ${when}.\n`,
        replyTo: host?.email,
      },
      background,
    ),
    host
      ? sendMail(
          {
            to: host.email,
            subject: `New booking: ${page.title} with ${input.name}`,
            text: `${input.name} (${input.email}) booked ${page.title} on ${when}.${input.note ? `\n\nNote: ${input.note}` : ""}\n`,
            replyTo: input.email,
          },
          background,
        )
      : null,
  ]);
  return { ok: true, start, end };
}

export function describeTime(iso: string, timezone: string, duration: number) {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
  return `${formatted} (${duration} minutes)`;
}

export async function listMeetings(actor: Actor) {
  const rows = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.hostId, actor.id), eq(meetings.orgId, actor.orgId)))
    .orderBy(desc(meetings.startsAt))
    .limit(300);
  const now = new Date().toISOString();
  const upcoming = rows.filter((m) => m.status === "booked" && m.endsAt >= now).reverse();
  const past = rows.filter((m) => !(m.status === "booked" && m.endsAt >= now));
  return { upcoming, past };
}

export const cancelInput = z.object({ id: z.string() });

export async function cancelMeeting(actor: Actor, { id }: z.infer<typeof cancelInput>) {
  const [meeting] = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.orgId, actor.orgId)));
  if (!meeting) throw new Invalid("No such meeting.");
  if (meeting.hostId !== actor.id) throw new Forbidden("Only the host can cancel this meeting.");
  if (meeting.status !== "booked") throw new Invalid("This meeting is already cancelled.");
  await db.update(meetings).set({ status: "cancelled" }).where(eq(meetings.id, id));
  const [page] = await db.select().from(bookingPages).where(eq(bookingPages.userId, actor.id));
  const timezone = page?.timezone ?? "UTC";
  const minutes = Math.round((Date.parse(meeting.endsAt) - Date.parse(meeting.startsAt)) / 60000);
  const result = await sendMail({
    to: meeting.email,
    subject: `Cancelled: ${meeting.title}`,
    text: `Hi ${meeting.name},\n\n${meeting.title} on ${describeTime(meeting.startsAt, timezone, minutes)} has been cancelled.\n`,
    replyTo: actor.email,
  });
  return { id, emailed: result.ok };
}

