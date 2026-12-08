import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { contacts, listMembers, lists, members } from "@/db/schema";
import { assertCanChange, canChange, Invalid, newId, type Actor } from "./actor";
import { contactFilter, idsMatching } from "./contacts";

export const listInput = z.object({ name: z.string().trim().min(1, "Name is required").max(200) });
export const renameListInput = listInput.extend({ id: z.string() });
/** Contacts named one by one, or every contact a filter matches. */
export const membershipInput = z.object({
  listId: z.string(),
  contactIds: z.array(z.string()).max(1000).optional(),
  filter: contactFilter.optional(),
});

export async function listLists(actor: Actor) {
  const rows = await db
    .select({
      id: lists.id,
      name: lists.name,
      ownerId: lists.ownerId,
      ownerEmail: members.email,
      count: sql<number>`(select count(*) from ${listMembers} where ${listMembers.listId} = ${lists.id})`,
    })
    .from(lists)
    .leftJoin(members, eq(members.id, lists.ownerId))
    .where(eq(lists.orgId, actor.orgId))
    .orderBy(asc(sql`lower(${lists.name})`));
  return rows.map((row) => ({ ...row, canChange: canChange(actor, row.ownerId) }));
}

export async function getList(actor: Actor, id: string) {
  const [list] = await db
    .select()
    .from(lists)
    .where(and(eq(lists.id, id), eq(lists.orgId, actor.orgId)));
  return list ? { ...list, canChange: canChange(actor, list.ownerId) } : null;
}

async function owned(actor: Actor, id: string) {
  const list = await getList(actor, id);
  if (!list) throw new Invalid("No such list.");
  assertCanChange(actor, list.ownerId, "list");
  return list;
}

export async function createList(actor: Actor, { name }: z.infer<typeof listInput>) {
  const id = newId();
  await db.insert(lists).values({ id, orgId: actor.orgId, ownerId: actor.id, name });
  return { id };
}

export async function renameList(actor: Actor, { id, name }: z.infer<typeof renameListInput>) {
  await owned(actor, id);
  await db.update(lists).set({ name }).where(eq(lists.id, id));
  return { id };
}

/** Deletes the list and its memberships; the contacts stay. */
export async function deleteList(actor: Actor, id: string) {
  await owned(actor, id);
  await db.batch([
    db.delete(listMembers).where(eq(listMembers.listId, id)),
    db.delete(lists).where(eq(lists.id, id)),
  ]);
  return { id };
}

async function resolveContacts(actor: Actor, input: z.infer<typeof membershipInput>) {
  const wanted = input.filter
    ? await idsMatching(actor, input.filter)
    : (input.contactIds ?? []);
  const found: string[] = [];
  for (let i = 0; i < wanted.length; i += 90) {
    const chunk = wanted.slice(i, i + 90);
    const rows = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.orgId, actor.orgId), inArray(contacts.id, chunk)));
    found.push(...rows.map((row) => row.id));
  }
  return found;
}

export async function addToList(actor: Actor, input: z.infer<typeof membershipInput>) {
  await owned(actor, input.listId);
  const ids = await resolveContacts(actor, input);
  let added = 0;
  for (let i = 0; i < ids.length; i += 45) {
    const rows = await db
      .insert(listMembers)
      .values(ids.slice(i, i + 45).map((contactId) => ({ listId: input.listId, contactId })))
      .onConflictDoNothing()
      .returning({ id: listMembers.contactId });
    added += rows.length;
  }
  return { added };
}

export async function removeFromList(actor: Actor, input: z.infer<typeof membershipInput>) {
  await owned(actor, input.listId);
  const ids = await resolveContacts(actor, input);
  for (let i = 0; i < ids.length; i += 90) {
    await db
      .delete(listMembers)
      .where(and(eq(listMembers.listId, input.listId), inArray(listMembers.contactId, ids.slice(i, i + 90))));
  }
  return { removed: ids.length };
}

export async function listOptions(actor: Actor) {
  return db
    .select({ id: lists.id, name: lists.name, ownerId: lists.ownerId })
    .from(lists)
    .where(eq(lists.orgId, actor.orgId))
    .orderBy(asc(sql`lower(${lists.name})`));
}
