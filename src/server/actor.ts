import { isAdmin, type EveryAppUser } from "@every-app/sdk/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { members } from "@/db/schema";

/** The verified person behind a call, as the Gateway signed them in. */
export type Actor = Pick<EveryAppUser, "id" | "email" | "orgId" | "orgRole">;

/** Thrown for a change the actor may not make; its message is shown to them. */
export class Forbidden extends Error {}
/** Thrown for input the app refuses; its message is shown to them. */
export class Invalid extends Error {}

export function admin(actor: Actor): boolean {
  return isAdmin(actor as EveryAppUser);
}

/** Owners change their own records; admins change anyone's. */
export function canChange(actor: Actor, ownerId: string): boolean {
  return ownerId === actor.id || admin(actor);
}

export function assertCanChange(actor: Actor, ownerId: string, what: string) {
  if (!canChange(actor, ownerId)) {
    throw new Forbidden(`Only its owner or an admin can change this ${what}.`);
  }
}

/** Records the member on first sight and keeps their email current. */
export async function rememberMember(actor: Actor): Promise<void> {
  await db
    .insert(members)
    .values({ id: actor.id, orgId: actor.orgId, email: actor.email })
    .onConflictDoUpdate({
      target: members.id,
      set: { email: actor.email },
      setWhere: sql`${members.email} <> excluded.email`,
    });
}

export function listMembers(actor: Actor) {
  return db
    .select({ id: members.id, email: members.email })
    .from(members)
    .where(sql`${members.orgId} = ${actor.orgId}`)
    .orderBy(members.email);
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
