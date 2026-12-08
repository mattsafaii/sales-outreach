import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Textarea } from "@/client/components/ui/textarea";
import { TASK_LABELS, errorMessage, fullName, localToday } from "@/client/lib/format";
import { closeTask, getTasks, sendTaskEmail } from "@/serverFunctions/tasks";

const WHEN = ["all", "today", "overdue", "upcoming"] as const;
const search = z.object({
  when: z.enum(WHEN).optional().catch(undefined),
  type: z.enum(["manual_email", "call", "social", "task"]).optional().catch(undefined),
  scope: z.enum(["mine", "everyone"]).optional().catch(undefined),
});

export const Route = createFileRoute("/tasks")({
  validateSearch: (input) => search.parse(input),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) =>
    getTasks({ data: { when: deps.when ?? "all", type: deps.type, scope: deps.scope ?? "mine", today: localToday() } }),
  head: () => ({ meta: [{ title: "Tasks" }] }),
  component: Tasks,
});

type Task = Awaited<ReturnType<typeof getTasks>>["tasks"][number];

const WHEN_LABELS = { all: "All open", today: "Due today", overdue: "Overdue", upcoming: "Upcoming" } as const;

function Tasks() {
  const data = Route.useLoaderData();
  const s = Route.useSearch();
  const navigate = useNavigate({ from: "/tasks" });
  const router = useRouter();
  const [drafting, setDrafting] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const when = s.when ?? "all";
  const today = localToday();

  async function close(task: Task, status: "done" | "skipped") {
    setError(null);
    try {
      await closeTask({ data: { id: task.id, status } });
      await router.invalidate();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  return (
    <Page>
      <PageHeader title="Tasks" description={`${data.tasks.length} open`} />
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1">
          {WHEN.map((value) => (
            <Button
              key={value}
              size="sm"
              variant={when === value ? "secondary" : "ghost"}
              data-testid={`tasks-filter-${value}`}
              aria-pressed={when === value}
              onClick={() => navigate({ search: (prev) => ({ ...prev, when: value === "all" ? undefined : value }), replace: true })}
            >
              {WHEN_LABELS[value]}
            </Button>
          ))}
        </div>
        <NativeSelect aria-label="Type" data-testid="task-type-filter" size="sm" value={s.type ?? ""} onChange={(e) => navigate({ search: (prev) => ({ ...prev, type: (e.target.value || undefined) as never }), replace: true })}>
          <NativeSelectOption value="">Any type</NativeSelectOption>
          {Object.entries(TASK_LABELS).map(([value, label]) => (
            <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
          ))}
        </NativeSelect>
        {data.canViewEveryone ? (
          <NativeSelect aria-label="Whose tasks" data-testid="tasks-scope" size="sm" value={data.everyone ? "everyone" : "mine"} onChange={(e) => navigate({ search: (prev) => ({ ...prev, scope: e.target.value === "everyone" ? "everyone" : undefined }), replace: true })}>
            <NativeSelectOption value="mine">My tasks</NativeSelectOption>
            <NativeSelectOption value="everyone">Everyone's tasks</NativeSelectOption>
          </NativeSelect>
        ) : null}
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {data.tasks.length === 0 ? (
        <EmptyState title="Nothing to do here" description="Tasks from sequences and the ones you add to contacts show up here." />
      ) : (
        <ul className="space-y-2">
          {data.tasks.map((task) => (
            <li key={task.id} data-testid="task-row" className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{TASK_LABELS[task.type]}</Badge>
                  <span className="font-medium">{fullName(task)}</span>
                  <span className="text-sm text-muted-foreground">{[task.title, task.company].filter(Boolean).join(", ")}</span>
                </div>
                {task.note ? <p className="text-sm">{task.note}</p> : null}
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className={task.dueDate < today ? "text-destructive" : undefined}>
                    {task.dueDate === today ? "Due today" : task.dueDate < today ? `Overdue since ${task.dueDate}` : `Due ${task.dueDate}`}
                  </span>
                  <span>·</span>
                  <span className="capitalize">{task.priority} priority</span>
                  {task.runId ? <><span>·</span><span>From a sequence</span></> : null}
                  {data.everyone ? <><span>·</span><span>{task.assigneeEmail}</span></> : null}
                </div>
              </div>
              {task.mine ? (
                <div className="flex gap-1">
                  {task.type === "manual_email" ? (
                    <Button size="sm" data-testid="task-send" onClick={() => setDrafting(task)}>Write email</Button>
                  ) : null}
                  <Button size="sm" variant="outline" data-testid="task-done" onClick={() => close(task, "done")}>Done</Button>
                  <Button size="sm" variant="ghost" data-testid="task-skip" onClick={() => close(task, "skipped")}>Skip</Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {drafting ? (
        <DraftDialog
          task={drafting}
          onClose={() => setDrafting(null)}
          onSent={async () => {
            setDrafting(null);
            await router.invalidate();
          }}
        />
      ) : null}
    </Page>
  );
}

function DraftDialog({ task, onClose, onSent }: { task: Task; onClose: () => void; onSent: () => void }) {
  const [subject, setSubject] = useState(task.emailSubject);
  const [body, setBody] = useState(task.emailBody);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title={`Email ${fullName(task)}`}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="draft-form" pending={pending} data-testid="draft-send">Send</Button>
        </>
      }
    >
      <form
        id="draft-form"
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          setError(null);
          try {
            await sendTaskEmail({ data: { id: task.id, subject, body } });
            onSent();
          } catch (cause) {
            setError(errorMessage(cause));
            setPending(false);
          }
        }}
      >
        <p className="text-sm text-muted-foreground">To {task.email}</p>
        <FormRow label="Subject" htmlFor="draft-subject">
          <Input id="draft-subject" data-testid="draft-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </FormRow>
        <FormRow label="Message" htmlFor="draft-body">
          <Textarea id="draft-body" data-testid="draft-body" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        </FormRow>
        <FormError message={error} />
      </form>
    </FormDialog>
  );
}
