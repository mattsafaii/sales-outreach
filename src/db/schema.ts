import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);

/** Everyone the Gateway has signed in here, keyed by the Gateway's user id. */
export const members = sqliteTable("members", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  email: text("email").notNull(),
  createdAt: createdAt(),
});

export const companies = sqliteTable(
  "companies",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    ownerId: text("owner_id").notNull(),
    name: text("name").notNull(),
    domain: text("domain").notNull().default(""),
    industry: text("industry").notNull().default(""),
    employees: integer("employees"),
    location: text("location").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("companies_org").on(t.orgId, t.name)],
);

export const CONTACT_STAGES = [
  "new",
  "contacted",
  "replied",
  "interested",
  "not_interested",
  "unsubscribed",
] as const;
export type ContactStage = (typeof CONTACT_STAGES)[number];

export const contacts = sqliteTable(
  "contacts",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    ownerId: text("owner_id").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull().default(""),
    // Stored lowercase: unique per organization.
    email: text("email").notNull(),
    title: text("title").notNull().default(""),
    phone: text("phone").notNull().default(""),
    location: text("location").notNull().default(""),
    companyId: text("company_id"),
    stage: text("stage").$type<ContactStage>().notNull().default("new"),
    // The secret in the contact's unsubscribe link.
    unsubscribeToken: text("unsubscribe_token").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("contacts_org_email").on(t.orgId, t.email),
    uniqueIndex("contacts_unsubscribe_token").on(t.unsubscribeToken),
    index("contacts_company").on(t.companyId),
  ],
);

export const lists = sqliteTable("lists", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const listMembers = sqliteTable(
  "list_members",
  {
    listId: text("list_id").notNull(),
    contactId: text("contact_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.contactId] }),
    index("list_members_contact").on(t.contactId),
  ],
);

export const sequences = sqliteTable("sequences", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  ownerId: text("owner_id").notNull(),
  name: text("name").notNull(),
  status: text("status").$type<"active" | "paused">().notNull().default("active"),
  createdAt: createdAt(),
});

export const STEP_TYPES = [
  "auto_email",
  "manual_email",
  "call",
  "social",
  "task",
] as const;
export type StepType = (typeof STEP_TYPES)[number];

export const sequenceSteps = sqliteTable(
  "sequence_steps",
  {
    id: text("id").primaryKey(),
    sequenceId: text("sequence_id").notNull(),
    position: integer("position").notNull(),
    type: text("type").$type<StepType>().notNull(),
    waitDays: integer("wait_days").notNull().default(0),
    subject: text("subject").notNull().default(""),
    body: text("body").notNull().default(""),
    note: text("note").notNull().default(""),
  },
  (t) => [index("sequence_steps_sequence").on(t.sequenceId, t.position)],
);

export type RunStatus =
  | "active"
  | "finished"
  | "replied"
  | "unsubscribed"
  | "removed";

/** One contact's way through one sequence. */
export const runs = sqliteTable(
  "runs",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    sequenceId: text("sequence_id").notNull(),
    contactId: text("contact_id").notNull(),
    status: text("status").$type<RunStatus>().notNull().default("active"),
    // Index of the step the run is on (0-based, ordered by position).
    stepIndex: integer("step_index").notNull().default(0),
    // When the current step is due; null while it waits on a task.
    dueAt: text("due_at"),
    // The app's origin when the contact was enrolled, for links in mail the cron sends.
    origin: text("origin").notNull(),
    enrolledBy: text("enrolled_by").notNull(),
    createdAt: createdAt(),
    endedAt: text("ended_at"),
  },
  (t) => [
    uniqueIndex("runs_one_active")
      .on(t.sequenceId, t.contactId)
      .where(sql`status = 'active'`),
    index("runs_due").on(t.status, t.dueAt),
    index("runs_contact").on(t.contactId),
  ],
);

/** Mail a sequence sent, or tried to. */
export const activities = sqliteTable(
  "activities",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    sequenceId: text("sequence_id").notNull(),
    runId: text("run_id").notNull(),
    contactId: text("contact_id").notNull(),
    toEmail: text("to_email").notNull(),
    subject: text("subject").notNull(),
    status: text("status").$type<"sent" | "failed">().notNull(),
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("activities_sequence").on(t.sequenceId, t.createdAt)],
);

export const TASK_TYPES = ["manual_email", "call", "social", "task"] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const PRIORITIES = ["high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const tasks = sqliteTable(
  "tasks",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    assigneeId: text("assignee_id").notNull(),
    contactId: text("contact_id").notNull(),
    runId: text("run_id"),
    type: text("type").$type<TaskType>().notNull(),
    // YYYY-MM-DD
    dueDate: text("due_date").notNull(),
    priority: text("priority").$type<Priority>().notNull().default("medium"),
    note: text("note").notNull().default(""),
    status: text("status")
      .$type<"open" | "done" | "skipped">()
      .notNull()
      .default("open"),
    // The prefilled draft of a manual email task.
    emailSubject: text("email_subject").notNull().default(""),
    emailBody: text("email_body").notNull().default(""),
    createdAt: createdAt(),
    closedAt: text("closed_at"),
  },
  (t) => [
    index("tasks_assignee").on(t.assigneeId, t.status, t.dueDate),
    index("tasks_run").on(t.runId),
  ],
);

export interface AvailabilityWindow {
  /** 0 is Sunday. */
  day: number;
  /** HH:MM in the page's time zone. */
  start: string;
  end: string;
}

export const bookingPages = sqliteTable(
  "booking_pages",
  {
    userId: text("user_id").primaryKey(),
    orgId: text("org_id").notNull(),
    slug: text("slug").notNull(),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(false),
    displayName: text("display_name").notNull(),
    title: text("title").notNull(),
    duration: integer("duration").notNull().default(30),
    timezone: text("timezone").notNull().default("UTC"),
    noticeHours: integer("notice_hours").notNull().default(4),
    availability: text("availability", { mode: "json" })
      .$type<AvailabilityWindow[]>()
      .notNull(),
  },
  (t) => [uniqueIndex("booking_pages_slug").on(t.slug)],
);

export const meetings = sqliteTable(
  "meetings",
  {
    id: text("id").primaryKey(),
    orgId: text("org_id").notNull(),
    hostId: text("host_id").notNull(),
    contactId: text("contact_id").notNull(),
    title: text("title").notNull(),
    // ISO instants in UTC.
    startsAt: text("starts_at").notNull(),
    endsAt: text("ends_at").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    note: text("note").notNull().default(""),
    status: text("status").$type<"booked" | "cancelled">().notNull().default("booked"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("meetings_one_per_slot")
      .on(t.hostId, t.startsAt)
      .where(sql`status = 'booked'`),
  ],
);
