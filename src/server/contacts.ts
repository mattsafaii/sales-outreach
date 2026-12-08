import { and, asc, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  CONTACT_STAGES,
  companies,
  contacts,
  listMembers,
  members,
  meetings,
  runs,
  tasks,
} from "@/db/schema";
import { assertCanChange, canChange, Invalid, newId, nowIso, type Actor } from "./actor";

export const PAGE_SIZE = 25;

const SORTS = ["name", "title", "company", "stage", "owner", "location", "created"] as const;

export const contactFilter = z.object({
  q: z.string().trim().max(200).optional(),
  title: z.string().trim().max(200).optional(),
  company: z.string().trim().max(200).optional(),
  companyId: z.string().optional(),
  stage: z.enum(CONTACT_STAGES).optional(),
  owner: z.string().optional(),
  location: z.string().trim().max(200).optional(),
  list: z.string().optional(),
  sort: z.enum(SORTS).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  page: z.number().int().min(1).optional(),
});
export type ContactFilter = z.infer<typeof contactFilter>;

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

export const contactInput = z.object({
  firstName: z.string().trim().min(1, "First name is required").max(100),
  lastName: z.string().trim().max(100).default(""),
  email,
  title: z.string().trim().max(200).default(""),
  phone: z.string().trim().max(50).default(""),
  location: z.string().trim().max(200).default(""),
  companyId: z.string().nullable().default(null),
  stage: z.enum(CONTACT_STAGES).default("new"),
});
export const updateContactInput = contactInput.extend({
  id: z.string(),
  ownerId: z.string().optional(),
});

function escapeLike(value: string) {
  return `%${value.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
function contains(column: SQL, value: string) {
  return sql`lower(${column}) like ${escapeLike(value)} escape '\\'`;
}

/** The WHERE clause a filter names, always inside the actor's organization. */
export function filterWhere(actor: Actor, filter: ContactFilter): SQL {
  const parts: SQL[] = [eq(contacts.orgId, actor.orgId)];
  if (filter.q) {
    parts.push(
      contains(
        sql`${contacts.firstName} || ' ' || ${contacts.lastName} || ' ' || ${contacts.email}`,
        filter.q,
      ),
    );
  }
  if (filter.title) parts.push(contains(sql`${contacts.title}`, filter.title));
  if (filter.location) parts.push(contains(sql`${contacts.location}`, filter.location));
  if (filter.company) parts.push(contains(sql`coalesce(${companies.name}, '')`, filter.company));
  if (filter.companyId) parts.push(eq(contacts.companyId, filter.companyId));
  if (filter.stage) parts.push(eq(contacts.stage, filter.stage));
  if (filter.owner) parts.push(eq(contacts.ownerId, filter.owner));
  if (filter.list) {
    parts.push(
      inArray(
        contacts.id,
        db.select({ id: listMembers.contactId }).from(listMembers).where(eq(listMembers.listId, filter.list)),
      ),
    );
  }
  return and(...parts)!;
}

function orderFor(filter: ContactFilter) {
  const dir = filter.dir === "desc" ? desc : asc;
  const name = sql`lower(${contacts.firstName} || ' ' || ${contacts.lastName})`;
  switch (filter.sort) {
    case "name": return [dir(name)];
    case "title": return [dir(sql`lower(${contacts.title})`), asc(name)];
    case "company": return [dir(sql`lower(coalesce(${companies.name}, ''))`), asc(name)];
    case "stage": return [dir(contacts.stage), asc(name)];
    case "owner": return [dir(members.email), asc(name)];
    case "location": return [dir(sql`lower(${contacts.location})`), asc(name)];
    default: return [desc(contacts.createdAt), desc(contacts.id)];
  }
}

const shown = {
  id: contacts.id,
  firstName: contacts.firstName,
  lastName: contacts.lastName,
  email: contacts.email,
  title: contacts.title,
  phone: contacts.phone,
  location: contacts.location,
  stage: contacts.stage,
  companyId: contacts.companyId,
  companyName: companies.name,
  ownerId: contacts.ownerId,
  ownerEmail: members.email,
};

export async function listContacts(actor: Actor, filter: ContactFilter) {
  const where = filterWhere(actor, filter);
  const page = filter.page ?? 1;
  const [rows, [count]] = await Promise.all([
    db
      .select(shown)
      .from(contacts)
      .leftJoin(companies, eq(companies.id, contacts.companyId))
      .leftJoin(members, eq(members.id, contacts.ownerId))
      .where(where)
      .orderBy(...orderFor(filter))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ total: sql<number>`count(*)` })
      .from(contacts)
      .leftJoin(companies, eq(companies.id, contacts.companyId))
      .where(where),
  ]);
  return {
    rows: rows.map((row) => ({ ...row, canChange: canChange(actor, row.ownerId) })),
    total: count?.total ?? 0,
    page,
    pageSize: PAGE_SIZE,
  };
}

/** Every contact id a filter matches, for bulk actions. */
export async function idsMatching(actor: Actor, filter: ContactFilter): Promise<string[]> {
  const rows = await db
    .select({ id: contacts.id })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .where(filterWhere(actor, filter));
  return rows.map((row) => row.id);
}

export async function getContact(actor: Actor, id: string) {
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.id, id), eq(contacts.orgId, actor.orgId)));
  return contact ?? null;
}

async function assertCompany(actor: Actor, companyId: string | null) {
  if (!companyId) return;
  const [company] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.orgId, actor.orgId)));
  if (!company) throw new Invalid("No such company.");
}

async function assertEmailFree(actor: Actor, address: string, except?: string) {
  const [taken] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.orgId, actor.orgId),
        eq(contacts.email, address),
        except ? ne(contacts.id, except) : undefined,
      ),
    );
  if (taken) throw new Invalid("A contact with this email already exists.");
}

function isUniqueViolation(error: unknown) {
  return String((error as { cause?: unknown })?.cause ?? error).includes("UNIQUE");
}

export async function createContact(actor: Actor, input: z.infer<typeof contactInput>, ownerId = actor.id) {
  await assertCompany(actor, input.companyId);
  await assertEmailFree(actor, input.email);
  const id = newId();
  try {
    await db.insert(contacts).values({
      id,
      orgId: actor.orgId,
      ownerId,
      unsubscribeToken: unsubscribeToken(),
      ...input,
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw new Invalid("A contact with this email already exists.");
    throw error;
  }
  return { id };
}

export function unsubscribeToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function updateContact(actor: Actor, { id, ownerId, ...input }: z.infer<typeof updateContactInput>) {
  const contact = await getContact(actor, id);
  if (!contact) throw new Invalid("No such contact.");
  assertCanChange(actor, contact.ownerId, "contact");
  await assertCompany(actor, input.companyId);
  await assertEmailFree(actor, input.email, id);
  if (ownerId && ownerId !== contact.ownerId) {
    const [owner] = await db
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, ownerId), eq(members.orgId, actor.orgId)));
    if (!owner) throw new Invalid("No such member.");
  }
  // Once unsubscribed, only the contact's own link can have changed it; keep it.
  const stage = contact.stage === "unsubscribed" ? "unsubscribed" : input.stage;
  try {
    await db
      .update(contacts)
      .set({ ...input, stage, ownerId: ownerId ?? contact.ownerId })
      .where(eq(contacts.id, id));
  } catch (error) {
    if (isUniqueViolation(error)) throw new Invalid("A contact with this email already exists.");
    throw error;
  }
  if (stage !== contact.stage && (stage === "replied" || stage === "unsubscribed")) {
    await stopRuns([id], stage);
  }
  return { id };
}

/** Ends a contact's active runs and closes their open tasks. */
export async function stopRuns(contactIds: string[], status: "replied" | "unsubscribed" | "removed") {
  if (!contactIds.length) return;
  const now = nowIso();
  const active = await db
    .select({ id: runs.id })
    .from(runs)
    .where(and(inArray(runs.contactId, contactIds), eq(runs.status, "active")));
  if (!active.length) return;
  const ids = active.map((run) => run.id);
  await db.batch([
    db.update(runs).set({ status, endedAt: now, dueAt: null }).where(inArray(runs.id, ids)),
    db
      .update(tasks)
      .set({ status: "skipped", closedAt: now })
      .where(and(inArray(tasks.runId, ids), eq(tasks.status, "open"))),
  ]);
}

export async function deleteContact(actor: Actor, id: string) {
  const contact = await getContact(actor, id);
  if (!contact) throw new Invalid("No such contact.");
  assertCanChange(actor, contact.ownerId, "contact");
  await db.batch([
    db.delete(listMembers).where(eq(listMembers.contactId, id)),
    db.delete(tasks).where(eq(tasks.contactId, id)),
    db.update(runs).set({ status: "removed", endedAt: nowIso(), dueAt: null }).where(and(eq(runs.contactId, id), eq(runs.status, "active"))),
    db.update(meetings).set({ status: "cancelled" }).where(and(eq(meetings.contactId, id), eq(meetings.status, "booked"), sql`${meetings.startsAt} > ${nowIso()}`)),
    db.delete(contacts).where(eq(contacts.id, id)),
  ]);
  return { id };
}

/** The unsubscribe link's page: who it is for, without changing anything. */
export async function findByUnsubscribeToken(token: string) {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(token)) return null;
  const [contact] = await db
    .select({ id: contacts.id, stage: contacts.stage })
    .from(contacts)
    .where(eq(contacts.unsubscribeToken, token));
  return contact ?? null;
}

export async function unsubscribe(token: string) {
  const contact = await findByUnsubscribeToken(token);
  if (!contact) return null;
  await db.update(contacts).set({ stage: "unsubscribed" }).where(eq(contacts.id, contact.id));
  await stopRuns([contact.id], "unsubscribed");
  return contact;
}

/** A booking visitor or inbound sender, matched by email within the organization. */
export async function findByEmail(orgId: string, address: string) {
  const [contact] = await db
    .select()
    .from(contacts)
    .where(and(eq(contacts.orgId, orgId), eq(contacts.email, address.trim().toLowerCase())));
  return contact ?? null;
}

