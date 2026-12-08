import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ChevronLeft, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { Textarea } from "@/client/components/ui/textarea";
import { RUN_LABELS, STEP_LABELS, errorMessage, formatDateTime, fullName } from "@/client/lib/format";
import {
  addStep,
  deleteSequence,
  deleteStep,
  enroll,
  getSequence,
  markReplied,
  moveStep,
  removeRun,
  renameSequence,
  setSequenceStatus,
  updateStep,
} from "@/serverFunctions/sequences";

export const Route = createFileRoute("/sequences/$sequenceId")({
  loader: async ({ params }) => {
    const detail = await getSequence({ data: { id: params.sequenceId } });
    if (!detail) throw notFound();
    return detail;
  },
  head: ({ loaderData }) => ({ meta: loaderData ? [{ title: loaderData.sequence.name }] : [] }),
  component: SequencePage,
});

type Detail = Awaited<ReturnType<typeof getSequence>> & {};
type Step = NonNullable<Detail>["steps"][number];

function SequencePage() {
  const { sequence, steps, counts, runs, activity, lists } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [stepEditing, setStepEditing] = useState<Step | "new" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [listId, setListId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await work();
      await router.invalidate();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  const chosenList = listId || lists[0]?.id || "";

  return (
    <Page>
      <PageHeader
        backLink={
          <Link to="/sequences" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden /> Sequences
          </Link>
        }
        title={sequence.name}
        description={
          <Badge data-testid="sequence-status" variant={sequence.status === "active" ? "success" : "secondary"}>
            {sequence.status === "active" ? "Active" : "Paused"}
          </Badge>
        }
        actions={
          sequence.canChange ? (
            <>
              <Button
                variant="outline"
                data-testid="sequence-status-toggle"
                pending={busy}
                onClick={() =>
                  act(() =>
                    setSequenceStatus({ data: { id: sequence.id, status: sequence.status === "active" ? "paused" : "active" } }),
                  )
                }
              >
                {sequence.status === "active" ? "Pause" : "Resume"}
              </Button>
              <Button variant="outline" onClick={() => setRenaming(true)}>Rename</Button>
              <Button variant="destructive" onClick={() => setDeleting(true)}>Delete</Button>
            </>
          ) : null
        }
      />

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <Stat label="Enrolled" value={counts.enrolled} testId="count-enrolled" />
        <Stat label="Active" value={counts.active} testId="count-active" />
        <Stat label="Finished" value={counts.finished} testId="count-finished" />
        <Stat label="Replied" value={counts.replied} testId="count-replied" />
        <Stat label="Unsubscribed" value={counts.unsubscribed} testId="count-unsubscribed" />
      </dl>

      <Section
        title="Steps"
        action={
          sequence.canChange ? (
            <Button variant="outline" size="sm" data-testid="add-step" onClick={() => setStepEditing("new")}>
              <Plus aria-hidden /> Add step
            </Button>
          ) : null
        }
      >
        {steps.length === 0 ? (
          <EmptyState title="No steps yet" description="Contacts can be enrolled once there is a step." />
        ) : (
          <ol className="space-y-2">
            {steps.map((step, index) => (
              <li key={step.id} data-testid="step-row" className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">{index + 1}. {STEP_LABELS[step.type]}</span>
                    <span className="text-muted-foreground">
                      {step.waitDays === 0 ? (index === 0 ? "right away" : "same day") : `after ${step.waitDays} ${step.waitDays === 1 ? "day" : "days"}`}
                    </span>
                  </div>
                  {step.subject ? <div className="text-sm">{step.subject}</div> : null}
                  {step.note ? <div className="text-sm text-muted-foreground">{step.note}</div> : null}
                </div>
                {sequence.canChange ? (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={index === 0} onClick={() => act(() => moveStep({ data: { id: step.id, direction: "up" } }))}>
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={index === steps.length - 1} onClick={() => act(() => moveStep({ data: { id: step.id, direction: "down" } }))}>
                      <ArrowDown aria-hidden />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => setStepEditing(step)}>Edit</Button>
                    <Button variant="ghost" size="sm" onClick={() => act(() => deleteStep({ data: { id: step.id } }))}>Delete</Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Section>

      {sequence.canChange ? (
        <Section title="Enroll a list">
          {lists.length === 0 ? (
            <p className="text-sm text-muted-foreground">No lists yet.</p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <NativeSelect aria-label="List" data-testid="enroll-list" value={chosenList} onChange={(e) => setListId(e.target.value)}>
                {lists.map((l) => (
                  <NativeSelectOption key={l.id} value={l.id}>{l.name}</NativeSelectOption>
                ))}
              </NativeSelect>
              <Button
                variant="outline"
                size="sm"
                data-testid="enroll-list-confirm"
                pending={busy}
                onClick={() =>
                  act(async () => {
                    const r = await enroll({ data: { sequenceId: sequence.id, listId: chosenList } });
                    const parts = [`Enrolled ${r.enrolled}.`];
                    if (r.unsubscribed) parts.push(`${r.unsubscribed} skipped: unsubscribed.`);
                    if (r.alreadyActive) parts.push(`${r.alreadyActive} already in this sequence.`);
                    setMessage(parts.join(" "));
                  })
                }
              >
                Enroll
              </Button>
              {message ? <span data-testid="enroll-result" className="text-sm text-muted-foreground">{message}</span> : null}
            </div>
          )}
        </Section>
      ) : null}

      <Section title="Enrolled contacts">
        {runs.length === 0 ? (
          <EmptyState title="Nobody enrolled yet" />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contact</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Step</TableHead>
                  <TableHead>Next</TableHead>
                  <TableHead className="sr-only">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.id} data-testid="run-row">
                    <TableCell>
                      <div className="font-medium">{fullName(run)}</div>
                      <div className="text-xs text-muted-foreground">{run.email}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={run.status === "active" ? "info" : run.status === "replied" ? "success" : "secondary"}>{RUN_LABELS[run.status]}</Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {run.status === "active" ? `${Math.min(run.stepIndex + 1, steps.length)} of ${steps.length}` : ""}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {run.status !== "active" ? "" : run.dueAt ? formatDateTime(run.dueAt) : "Waiting on a task"}
                    </TableCell>
                    <TableCell>
                      {sequence.canChange && run.status === "active" ? (
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" data-testid="run-mark-replied" onClick={() => act(() => markReplied({ data: { runId: run.id } }))}>Mark replied</Button>
                          <Button variant="ghost" size="sm" data-testid="run-remove" onClick={() => act(() => removeRun({ data: { runId: run.id } }))}>Remove</Button>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      <Section title="Sent emails">
        {activity.length === 0 ? (
          <EmptyState title="No emails sent yet" />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activity.map((a) => (
                  <TableRow key={a.id} data-testid="activity-row">
                    <TableCell className="text-muted-foreground">{formatDateTime(a.createdAt)}</TableCell>
                    <TableCell>{a.toEmail}</TableCell>
                    <TableCell>{a.subject}</TableCell>
                    <TableCell>
                      {a.status === "sent" ? (
                        <Badge variant="success">Sent</Badge>
                      ) : (
                        <Badge variant="warning" title={a.error ?? undefined}>
                          {a.error === "integration_not_configured" ? "Not sent: email isn't set up" : "Not sent, retrying"}
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      {stepEditing ? (
        <StepDialog
          sequenceId={sequence.id}
          step={stepEditing === "new" ? null : stepEditing}
          onClose={() => setStepEditing(null)}
          onSaved={async () => {
            setStepEditing(null);
            await router.invalidate();
          }}
        />
      ) : null}
      {renaming ? (
        <RenameDialog
          id={sequence.id}
          name={sequence.name}
          onClose={() => setRenaming(false)}
          onSaved={async () => {
            setRenaming(false);
            await router.invalidate();
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={`Delete ${sequence.name}?`}
          confirmLabel="Delete sequence"
          destructive
          pending={busy}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            setBusy(true);
            try {
              await deleteSequence({ data: { id: sequence.id } });
              await navigate({ to: "/sequences" });
            } catch (cause) {
              setError(errorMessage(cause));
              setDeleting(false);
              setBusy(false);
            }
          }}
        >
          Its runs, open tasks and email log go with it.
        </ConfirmDialog>
      ) : null}
    </Page>
  );
}

function Stat({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums" data-testid={testId}>{value}</dd>
    </div>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function StepDialog({ sequenceId, step, onClose, onSaved }: { sequenceId: string; step: Step | null; onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<Step["type"]>(step?.type ?? "auto_email");
  const [waitDays, setWaitDays] = useState(String(step?.waitDays ?? 0));
  const [subject, setSubject] = useState(step?.subject ?? "");
  const [body, setBody] = useState(step?.body ?? "");
  const [note, setNote] = useState(step?.note ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEmail = type === "auto_email" || type === "manual_email";

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const wait = Number(waitDays);
    if (!Number.isInteger(wait) || wait < 0) {
      setError("Wait must be a whole number of days.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const fields = { type, waitDays: wait, subject: isEmail ? subject : "", body: isEmail ? body : "", note };
      if (step) await updateStep({ data: { id: step.id, ...fields } });
      else await addStep({ data: { sequenceId, ...fields } });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      title={step ? "Edit step" : "Add step"}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="step-form" pending={pending} data-testid="step-save">Save</Button>
        </>
      }
    >
      <form id="step-form" onSubmit={save} className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormRow label="Type" htmlFor="step-type">
            <NativeSelect id="step-type" data-testid="step-type" value={type} onChange={(e) => setType(e.target.value as Step["type"])} className="w-full">
              {Object.entries(STEP_LABELS).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
          <FormRow label="Wait (days)" htmlFor="step-wait">
            <Input id="step-wait" data-testid="step-wait" inputMode="numeric" value={waitDays} onChange={(e) => setWaitDays(e.target.value)} />
          </FormRow>
        </div>
        {isEmail ? (
          <>
            <FormRow label="Subject" htmlFor="step-subject">
              <Input id="step-subject" data-testid="step-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
            </FormRow>
            <FormRow label="Body" htmlFor="step-body">
              <Textarea id="step-body" data-testid="step-body" rows={7} value={body} onChange={(e) => setBody(e.target.value)} />
            </FormRow>
            <p className="text-xs text-muted-foreground">
              Merge fields: {"{{first_name}}"}, {"{{company}}"}, {"{{title}}"}
            </p>
          </>
        ) : null}
        <FormRow label="Note" htmlFor="step-note">
          <Input id="step-note" data-testid="step-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </FormRow>
        <FormError message={error} />
      </form>
    </FormDialog>
  );
}

function RenameDialog({ id, name: initial, onClose, onSaved }: { id: string; name: string; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title="Rename sequence"
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="rename-form" pending={pending}>Save</Button>
        </>
      }
    >
      <form
        id="rename-form"
        className="grid gap-3"
        onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          try {
            await renameSequence({ data: { id, name } });
            onSaved();
          } catch (cause) {
            setError(errorMessage(cause));
            setPending(false);
          }
        }}
      >
        <FormRow label="Name" htmlFor="rename-name">
          <Input id="rename-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormRow>
        <FormError message={error} />
      </form>
    </FormDialog>
  );
}
