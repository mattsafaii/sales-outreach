import { and, asc, eq, gt, lt, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { PRIORITIES, TASK_TYPES, activities, companies, contacts, members, runs, tasks } from "@/db/schema";
import { admin, Forbidden, Invalid, newId, nowIso, type Actor } from "./actor";
import { getContact } from "./contacts";
import { mailProblem, sendMail } from "./mail";
import { renderMergeFields } from "./merge";
import { advanceRun } from "./sequences";

export const taskFilter = z.object({
  when: z.enum(["all", "today", "overdue", "upcoming"]).default("all"),
  type: z.enum(TASK_TYPES).optional(),
  scope: z.enum(["mine", "everyone"]).default("mine"),
  /** The person's own date, YYYY-MM-DD. */
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export const taskInput = z.object({
  contactId: z.string(),
  type: z.enum(TASK_TYPES),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a due date"),
  priority: z.enum(PRIORITIES).default("medium"),
  note: z.string().trim().max(2000).default(""),
});
export const closeTaskInput = z.object({ id: z.string(), status: z.enum(["done", "skipped"]) });
export const sendTaskInput = z.object({
  id: z.string(),
  subject: z.string().trim().min(1, "Subject is required").max(300),
  body: z.string().trim().min(1, "Write the email first").max(20_000),
});

export async function listTasks(actor: Actor, filter: z.infer<typeof taskFilter>) {
  const everyone = filter.scope === "everyone" && admin(actor);
  const parts: (SQL | undefined)[] = [
    eq(tasks.orgId, actor.orgId),
    eq(tasks.status, "open"),
    everyone ? undefined : eq(tasks.assigneeId, actor.id),
    filter.type ? eq(tasks.type, filter.type) : undefined,
  ];
  if (filter.when === "today") parts.push(eq(tasks.dueDate, filter.today));
  if (filter.when === "overdue") parts.push(lt(tasks.dueDate, filter.today));
  if (filter.when === "upcoming") parts.push(gt(tasks.dueDate, filter.today));
  const rows = await db
    .select({
      id: tasks.id,
      type: tasks.type,
      dueDate: tasks.dueDate,
      priority: tasks.priority,
      note: tasks.note,
      runId: tasks.runId,
      emailSubject: tasks.emailSubject,
      emailBody: tasks.emailBody,
      assigneeId: tasks.assigneeId,
      assigneeEmail: members.email,
      contactId: contacts.id,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      email: contacts.email,
      title: contacts.title,
      company: companies.name,
      stage: contacts.stage,
    })
    .from(tasks)
    .innerJoin(contacts, eq(contacts.id, tasks.contactId))
    .leftJoin(companies, eq(companies.id, contacts.companyId))
    .leftJoin(members, eq(members.id, tasks.assigneeId))
    .where(and(...parts))
    .orderBy(
      asc(tasks.dueDate),
      asc(sql`case ${tasks.priority} when 'high' then 0 when 'medium' then 1 else 2 end`),
      asc(tasks.createdAt),
    )
    .limit(500);
  return {
    tasks: rows.map((row) => ({ ...row, mine: row.assigneeId === actor.id })),
    everyone,
    canViewEveryone: admin(actor),
  };
}

export async function createTask(actor: Actor, input: z.infer<typeof taskInput>) {
  const contact = await getContact(actor, input.contactId);
  if (!contact) throw new Invalid("No such contact.");
  let emailBody = "";
  if (input.type === "manual_email") {
    const [company] = contact.companyId
      ? await db.select({ name: companies.name }).from(companies).where(eq(companies.id, contact.companyId))
      : [];
    emailBody = renderMergeFields("Hi {{first_name}},\n\n", {
      firstName: contact.firstName,
      title: contact.title,
      company: company?.name ?? null,
    });
  }
  const id = newId();
  await db.insert(tasks).values({
    id,
    orgId: actor.orgId,
    assigneeId: actor.id,
    contactId: contact.id,
    type: input.type,
    dueDate: input.dueDate,
    priority: input.priority,
    note: input.note,
    emailBody,
  });
  return { id };
}

/** A task its assignee may act on; nobody else's. */
async function ownTask(actor: Actor, id: string) {
  const [task] = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.orgId, actor.orgId)));
  if (!task) throw new Invalid("No such task.");
  if (task.assigneeId !== actor.id) throw new Forbidden("Only the person it is assigned to can work this task.");
  if (task.status !== "open") throw new Invalid("This task is already closed.");
  return task;
}

async function close(task: typeof tasks.$inferSelect, status: "done" | "skipped") {
  const closed = await db
    .update(tasks)
    .set({ status, closedAt: nowIso() })
    .where(and(eq(tasks.id, task.id), eq(tasks.status, "open")))
    .returning({ id: tasks.id });
  if (!closed.length || !task.runId) return;
  const [run] = await db.select().from(runs).where(eq(runs.id, task.runId));
  if (run && run.status === "active" && run.dueAt === null) await advanceRun(run.id, run.stepIndex);
}

export async function closeTask(actor: Actor, { id, status }: z.infer<typeof closeTaskInput>) {
  const task = await ownTask(actor, id);
  await close(task, status);
  return { id };
}

/** Sends a manual email task's draft, then completes the task. */
export async function sendTaskEmail(actor: Actor, input: z.infer<typeof sendTaskInput>) {
  const task = await ownTask(actor, input.id);
  if (task.type !== "manual_email") throw new Invalid("This task has no email.");
  const contact = await getContact(actor, task.contactId);
  if (!contact) throw new Invalid("No such contact.");
  if (contact.stage === "unsubscribed") throw new Invalid("This contact has unsubscribed and can't be emailed.");
  const result = await sendMail({ to: contact.email, subject: input.subject, text: input.body, replyTo: actor.email });
  if (!result.ok) throw new Invalid(mailProblem(result.code));
  if (task.runId) {
    const [run] = await db.select().from(runs).where(eq(runs.id, task.runId));
    if (run) {
      await db.insert(activities).values({
        id: newId(),
        orgId: actor.orgId,
        sequenceId: run.sequenceId,
        runId: run.id,
        contactId: contact.id,
        toEmail: contact.email,
        subject: input.subject,
        status: "sent",
      });
    }
  }
  await db
    .update(contacts)
    .set({ stage: "contacted" })
    .where(and(eq(contacts.id, contact.id), eq(contacts.stage, "new")));
  await close(task, "done");
  return { id: task.id };
}
