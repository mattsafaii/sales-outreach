import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  STEP_TYPES,
  activities,
  companies,
  contacts,
  listMembers,
  members,
  runs,
  sequenceSteps,
  sequences,
  tasks,
  type StepType,
} from "@/db/schema";
import { assertCanChange, canChange, Invalid, newId, nowIso, type Actor } from "./actor";
import { contactFilter, idsMatching } from "./contacts";
import { getList } from "./lists";
import { sendMail } from "./mail";
import { renderMergeFields, withUnsubscribeLink } from "./merge";

const DAY = 86_400_000;

export const sequenceInput = z.object({ name: z.string().trim().min(1, "Name is required").max(200) });
export const renameSequenceInput = sequenceInput.extend({ id: z.string() });
export const statusInput = z.object({ id: z.string(), status: z.enum(["active", "paused"]) });
export const stepInput = z
  .object({
    sequenceId: z.string(),
    type: z.enum(STEP_TYPES),
    waitDays: z.number().int().min(0).max(365),
    subject: z.string().trim().max(300).default(""),
    body: z.string().max(20_000).default(""),
    note: z.string().trim().max(2000).default(""),
  })
  .refine(
    (step) => !isEmail(step.type) || (step.subject.length > 0 && step.body.trim().length > 0),
    { message: "An email step needs a subject and a body", path: ["subject"] },
  );
export const updateStepInput = z.object({
  id: z.string(),
  type: z.enum(STEP_TYPES),
  waitDays: z.number().int().min(0).max(365),
  subject: z.string().trim().max(300).default(""),
  body: z.string().max(20_000).default(""),
  note: z.string().trim().max(2000).default(""),
});
export const moveStepInput = z.object({ id: z.string(), direction: z.enum(["up", "down"]) });
export const enrollInput = z.object({
  sequenceId: z.string(),
  contactIds: z.array(z.string()).max(1000).optional(),
  listId: z.string().optional(),
  filter: contactFilter.optional(),
});
export const runInput = z.object({ runId: z.string() });

function isEmail(type: StepType) {
  return type === "auto_email" || type === "manual_email";
}

export async function listSequences(actor: Actor) {
  const rows = await db
    .select({
      id: sequences.id,
      name: sequences.name,
      status: sequences.status,
      ownerId: sequences.ownerId,
      ownerEmail: members.email,
      steps: sql<number>`(select count(*) from ${sequenceSteps} where ${sequenceSteps.sequenceId} = ${sequences.id})`,
      active: sql<number>`(select count(*) from ${runs} where ${runs.sequenceId} = ${sequences.id} and ${runs.status} = 'active')`,
      enrolled: sql<number>`(select count(*) from ${runs} where ${runs.sequenceId} = ${sequences.id})`,
    })
    .from(sequences)
    .leftJoin(members, eq(members.id, sequences.ownerId))
    .where(eq(sequences.orgId, actor.orgId))
    .orderBy(desc(sequences.createdAt));
  return rows.map((row) => ({ ...row, canChange: canChange(actor, row.ownerId) }));
}

async function findSequence(actor: Actor, id: string) {
  const [sequence] = await db
    .select()
    .from(sequences)
    .where(and(eq(sequences.id, id), eq(sequences.orgId, actor.orgId)));
  return sequence ?? null;
}

async function owned(actor: Actor, id: string) {
  const sequence = await findSequence(actor, id);
  if (!sequence) throw new Invalid("No such sequence.");
  assertCanChange(actor, sequence.ownerId, "sequence");
  return sequence;
}

function stepsOf(sequenceId: string) {
  return db
    .select()
    .from(sequenceSteps)
    .where(eq(sequenceSteps.sequenceId, sequenceId))
    .orderBy(asc(sequenceSteps.position), asc(sequenceSteps.id));
}

export async function getSequence(actor: Actor, id: string) {
  const sequence = await findSequence(actor, id);
  if (!sequence) return null;
  const [steps, counts, runRows, activity] = await Promise.all([
    stepsOf(id),
    db
      .select({ status: runs.status, n: sql<number>`count(*)` })
      .from(runs)
      .where(eq(runs.sequenceId, id))
      .groupBy(runs.status),
    db
      .select({
        id: runs.id,
        status: runs.status,
        stepIndex: runs.stepIndex,
        dueAt: runs.dueAt,
        createdAt: runs.createdAt,
        contactId: runs.contactId,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
      })
      .from(runs)
      .innerJoin(contacts, eq(contacts.id, runs.contactId))
      .where(eq(runs.sequenceId, id))
      .orderBy(desc(runs.createdAt))
      .limit(200),
    db
      .select({
        id: activities.id,
        toEmail: activities.toEmail,
        subject: activities.subject,
        status: activities.status,
        error: activities.error,
        createdAt: activities.createdAt,
      })
      .from(activities)
      .where(eq(activities.sequenceId, id))
      .orderBy(desc(activities.createdAt))
      .limit(100),
  ]);
  const by = Object.fromEntries(counts.map((c) => [c.status, c.n]));
  return {
    sequence: { ...sequence, canChange: canChange(actor, sequence.ownerId) },
    steps,
    counts: {
      enrolled: counts.reduce((sum, c) => sum + c.n, 0),
      active: by.active ?? 0,
      finished: by.finished ?? 0,
      replied: by.replied ?? 0,
      unsubscribed: by.unsubscribed ?? 0,
    },
    runs: runRows,
    activity,
  };
}

export async function createSequence(actor: Actor, { name }: z.infer<typeof sequenceInput>) {
  const id = newId();
  await db.insert(sequences).values({ id, orgId: actor.orgId, ownerId: actor.id, name });
  return { id };
}

export async function renameSequence(actor: Actor, { id, name }: z.infer<typeof renameSequenceInput>) {
  await owned(actor, id);
  await db.update(sequences).set({ name }).where(eq(sequences.id, id));
  return { id };
}

export async function setStatus(actor: Actor, { id, status }: z.infer<typeof statusInput>) {
  await owned(actor, id);
  await db.update(sequences).set({ status }).where(eq(sequences.id, id));
  return { id, status };
}

export async function deleteSequence(actor: Actor, id: string) {
  await owned(actor, id);
  const runIds = db.select({ id: runs.id }).from(runs).where(eq(runs.sequenceId, id));
  await db.batch([
    db.delete(tasks).where(and(inArray(tasks.runId, runIds), eq(tasks.status, "open"))),
    db.delete(activities).where(eq(activities.sequenceId, id)),
    db.delete(runs).where(eq(runs.sequenceId, id)),
    db.delete(sequenceSteps).where(eq(sequenceSteps.sequenceId, id)),
    db.delete(sequences).where(eq(sequences.id, id)),
  ]);
  return { id };
}

export async function addStep(actor: Actor, input: z.infer<typeof stepInput>) {
  await owned(actor, input.sequenceId);
  const [last] = await db
    .select({ position: sql<number>`coalesce(max(${sequenceSteps.position}), -1)` })
    .from(sequenceSteps)
    .where(eq(sequenceSteps.sequenceId, input.sequenceId));
  const id = newId();
  await db.insert(sequenceSteps).values({ id, ...input, position: (last?.position ?? -1) + 1 });
  return { id };
}

async function ownedStep(actor: Actor, id: string) {
  const [step] = await db.select().from(sequenceSteps).where(eq(sequenceSteps.id, id));
  if (!step) throw new Invalid("No such step.");
  await owned(actor, step.sequenceId);
  return step;
}

export async function updateStep(actor: Actor, { id, ...input }: z.infer<typeof updateStepInput>) {
  await ownedStep(actor, id);
  if (isEmail(input.type) && (!input.subject || !input.body.trim())) {
    throw new Invalid("An email step needs a subject and a body");
  }
  await db.update(sequenceSteps).set(input).where(eq(sequenceSteps.id, id));
  return { id };
}

export async function deleteStep(actor: Actor, id: string) {
  const step = await ownedStep(actor, id);
  await db.delete(sequenceSteps).where(eq(sequenceSteps.id, id));
  return { id: step.id };
}

export async function moveStep(actor: Actor, { id, direction }: z.infer<typeof moveStepInput>) {
  const step = await ownedStep(actor, id);
  const steps = await stepsOf(step.sequenceId);
  const at = steps.findIndex((s) => s.id === id);
  const other = steps[direction === "up" ? at - 1 : at + 1];
  if (!other) return { id };
  const ordered = [...steps];
  ordered[at] = other;
  ordered[direction === "up" ? at - 1 : at + 1] = step;
  for (const [position, s] of ordered.entries()) {
    if (s.position !== position) {
      await db.update(sequenceSteps).set({ position }).where(eq(sequenceSteps.id, s.id));
    }
  }
  return { id };
}

/**
 * Enrolls contacts, one by one, from a list or from a filter. Unsubscribed
 * contacts and contacts already in an active run of this sequence are skipped.
 */
export async function enroll(actor: Actor, input: z.infer<typeof enrollInput>, origin: string) {
  const sequence = await owned(actor, input.sequenceId);
  const steps = await stepsOf(sequence.id);
  if (!steps.length) throw new Invalid("Add a step before enrolling contacts.");
  let wanted: string[];
  if (input.listId) {
    const list = await getList(actor, input.listId);
    if (!list) throw new Invalid("No such list.");
    wanted = (
      await db.select({ id: listMembers.contactId }).from(listMembers).where(eq(listMembers.listId, list.id))
    ).map((row) => row.id);
  } else if (input.filter) {
    wanted = await idsMatching(actor, input.filter);
  } else {
    wanted = input.contactIds ?? [];
  }
  const dueAt = new Date(Date.now() + steps[0]!.waitDays * DAY).toISOString();
  let enrolled = 0;
  let unsubscribed = 0;
  let found = 0;
  for (let i = 0; i < wanted.length; i += 40) {
    const rows = await db
      .select({ id: contacts.id, stage: contacts.stage })
      .from(contacts)
      .where(and(eq(contacts.orgId, actor.orgId), inArray(contacts.id, wanted.slice(i, i + 40))));
    found += rows.length;
    const eligible = rows.filter((row) => row.stage !== "unsubscribed");
    unsubscribed += rows.length - eligible.length;
    if (!eligible.length) continue;
    const inserted = await db
      .insert(runs)
      .values(
        eligible.map((row) => ({
          id: newId(),
          orgId: actor.orgId,
          sequenceId: sequence.id,
          contactId: row.id,
          dueAt,
          origin,
          enrolledBy: actor.id,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: runs.id });
    enrolled += inserted.length;
  }
  return { enrolled, unsubscribed, alreadyActive: found - unsubscribed - enrolled };
}

async function ownedRun(actor: Actor, runId: string) {
  const [run] = await db
    .select()
    .from(runs)
    .where(and(eq(runs.id, runId), eq(runs.orgId, actor.orgId)));
  if (!run) throw new Invalid("No such enrollment.");
  await owned(actor, run.sequenceId);
  return run;
}

export async function markReplied(actor: Actor, { runId }: z.infer<typeof runInput>) {
  const run = await ownedRun(actor, runId);
  if (run.status !== "active") throw new Invalid("This enrollment has already ended.");
  await endRun(run.id, "replied");
  await db
    .update(contacts)
    .set({ stage: "replied" })
    .where(and(eq(contacts.id, run.contactId), sql`${contacts.stage} <> 'unsubscribed'`));
  return { id: run.id };
}

export async function removeRun(actor: Actor, { runId }: z.infer<typeof runInput>) {
  const run = await ownedRun(actor, runId);
  if (run.status !== "active") throw new Invalid("This enrollment has already ended.");
  await endRun(run.id, "removed");
  return { id: run.id };
}

async function endRun(runId: string, status: "replied" | "removed" | "unsubscribed" | "finished") {
  const now = nowIso();
  await db.batch([
    db.update(runs).set({ status, endedAt: now, dueAt: null }).where(and(eq(runs.id, runId), eq(runs.status, "active"))),
    db.update(tasks).set({ status: "skipped", closedAt: now }).where(and(eq(tasks.runId, runId), eq(tasks.status, "open"))),
  ]);
}

/** Moves a run past its current step: to the next one, or to finished. */
export async function advanceRun(runId: string, fromIndex: number) {
  const [run] = await db.select().from(runs).where(eq(runs.id, runId));
  if (!run || run.status !== "active" || run.stepIndex !== fromIndex) return;
  const steps = await stepsOf(run.sequenceId);
  const next = steps[fromIndex + 1];
  if (!next) {
    await db
      .update(runs)
      .set({ status: "finished", endedAt: nowIso(), dueAt: null })
      .where(and(eq(runs.id, runId), eq(runs.stepIndex, fromIndex)));
    return;
  }
  await db
    .update(runs)
    .set({ stepIndex: fromIndex + 1, dueAt: new Date(Date.now() + next.waitDays * DAY).toISOString() })
    .where(and(eq(runs.id, runId), eq(runs.stepIndex, fromIndex), eq(runs.status, "active")));
}

const RETRY_MS = 60 * 60 * 1000;

/**
 * The minute cron: every due run of an active sequence takes its current
 * step. An automatic email is sent; any other step becomes a task for the
 * sequence's owner and the run waits for it.
 */
export async function processDueRuns(now = new Date()) {
  const due = await db
    .select({ run: runs, ownerId: sequences.ownerId })
    .from(runs)
    .innerJoin(sequences, eq(sequences.id, runs.sequenceId))
    .where(and(eq(runs.status, "active"), eq(sequences.status, "active"), lte(runs.dueAt, now.toISOString())))
    .orderBy(asc(runs.dueAt))
    .limit(50);
  for (const { run, ownerId } of due) {
    try {
      await takeStep(run, ownerId, now);
    } catch (error) {
      console.error("sequence step failed", run.id, error);
    }
  }
  return due.length;
}

async function takeStep(run: typeof runs.$inferSelect, ownerId: string, now: Date) {
  // Claim the step so an overlapping tick never takes it twice.
  const lease = new Date(now.getTime() + RETRY_MS).toISOString();
  const claimed = await db
    .update(runs)
    .set({ dueAt: lease })
    .where(and(eq(runs.id, run.id), eq(runs.status, "active"), eq(runs.stepIndex, run.stepIndex), eq(runs.dueAt, run.dueAt!)))
    .returning({ id: runs.id });
  if (!claimed.length) return;

  const steps = await stepsOf(run.sequenceId);
  const step = steps[run.stepIndex];
  if (!step) {
    await endRun(run.id, "finished");
    return;
  }
  const [contact] = await db
    .select({ contact: contacts, company: companies.name, ownerEmail: members.email })
    .from(contacts)
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .leftJoin(members, eq(members.id, ownerId))
    .where(eq(contacts.id, run.contactId));
  if (!contact) {
    await endRun(run.id, "removed");
    return;
  }
  if (contact.contact.stage === "unsubscribed") {
    await endRun(run.id, "unsubscribed");
    return;
  }
  const merge = { firstName: contact.contact.firstName, title: contact.contact.title, company: contact.company };
  const subject = renderMergeFields(step.subject, merge);
  const body = renderMergeFields(step.body, merge);

  if (step.type === "auto_email") {
    const link = `${run.origin}/u/${contact.contact.unsubscribeToken}`;
    const result = await sendMail(
      {
        to: contact.contact.email,
        subject,
        text: withUnsubscribeLink(body, link),
        replyTo: contact.ownerEmail ?? undefined,
      },
      { organizationId: run.orgId },
    );
    await db.insert(activities).values({
      id: newId(),
      orgId: run.orgId,
      sequenceId: run.sequenceId,
      runId: run.id,
      contactId: run.contactId,
      toEmail: contact.contact.email,
      subject,
      status: result.ok ? "sent" : "failed",
      error: result.ok ? null : result.code,
    });
    if (!result.ok) return; // The lease brings it back in an hour.
    await db
      .update(contacts)
      .set({ stage: "contacted" })
      .where(and(eq(contacts.id, run.contactId), eq(contacts.stage, "new")));
    await advanceRun(run.id, run.stepIndex);
    return;
  }

  await db.batch([
    db.insert(tasks).values({
      id: newId(),
      orgId: run.orgId,
      assigneeId: ownerId,
      contactId: run.contactId,
      runId: run.id,
      type: step.type,
      dueDate: now.toISOString().slice(0, 10),
      priority: "medium",
      note: step.note,
      emailSubject: subject,
      emailBody: body,
    }),
    db.update(runs).set({ dueAt: null }).where(eq(runs.id, run.id)),
  ]);
}

/** Inbound mail from a contact ends their active runs as replied. */
export async function markRepliedByEmail(from: string) {
  const address = from.trim().toLowerCase();
  const found = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(eq(contacts.email, address));
  if (!found.length) return 0;
  const ids = found.map((c) => c.id);
  const active = await db
    .select({ id: runs.id })
    .from(runs)
    .where(and(inArray(runs.contactId, ids), eq(runs.status, "active")));
  for (const run of active) await endRun(run.id, "replied");
  if (active.length) {
    await db
      .update(contacts)
      .set({ stage: "replied" })
      .where(and(inArray(contacts.id, ids), sql`${contacts.stage} <> 'unsubscribed'`));
  }
  return active.length;
}

export async function sequenceOptions(actor: Actor) {
  const rows = await db
    .select({ id: sequences.id, name: sequences.name, ownerId: sequences.ownerId })
    .from(sequences)
    .where(eq(sequences.orgId, actor.orgId))
    .orderBy(asc(sql`lower(${sequences.name})`));
  return rows.filter((row) => canChange(actor, row.ownerId));
}

