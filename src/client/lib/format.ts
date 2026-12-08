export const STAGE_LABELS = {
  new: "New",
  contacted: "Contacted",
  replied: "Replied",
  interested: "Interested",
  not_interested: "Not interested",
  unsubscribed: "Unsubscribed",
} as const;

export const STEP_LABELS = {
  auto_email: "Automatic email",
  manual_email: "Manual email",
  call: "Call",
  social: "Social",
  task: "Task",
} as const;

export const TASK_LABELS = {
  manual_email: "Email",
  call: "Call",
  social: "Social",
  task: "Task",
} as const;

export const RUN_LABELS = {
  active: "Active",
  finished: "Finished",
  replied: "Replied",
  unsubscribed: "Unsubscribed",
  removed: "Removed",
} as const;

/** A thrown server error as one sentence. */
export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  try {
    const issues = JSON.parse(message) as { message?: string }[];
    if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
  } catch {
    // Not a validation error.
  }
  return message || "Something went wrong.";
}

/** Today in the person's own time zone, YYYY-MM-DD. */
export function localToday(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function fullName(person: { firstName: string; lastName: string }) {
  return `${person.firstName} ${person.lastName}`.trim();
}

export function formatDateTime(iso: string, timeZone?: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
