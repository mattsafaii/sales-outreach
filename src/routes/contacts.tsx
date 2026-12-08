import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ArrowUpDown, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { z } from "zod";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Alert, AlertDescription } from "@/client/components/ui/alert";
import { Button } from "@/client/components/ui/button";
import { Checkbox } from "@/client/components/ui/checkbox";
import { Input } from "@/client/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { ContactDialog, type EditableContact } from "@/client/features/ContactDialog";
import { StageBadge } from "@/client/features/StageBadge";
import { TaskDialog } from "@/client/features/TaskDialog";
import { STAGE_LABELS, errorMessage, fullName } from "@/client/lib/format";
import { deleteContact, getContactsPage } from "@/serverFunctions/contacts";
import { addToList, removeFromList } from "@/serverFunctions/lists";
import { enroll } from "@/serverFunctions/sequences";

const STAGES = Object.keys(STAGE_LABELS) as (keyof typeof STAGE_LABELS)[];
const SORTS = ["name", "title", "company", "stage", "owner", "location", "created"] as const;

const search = z.object({
  q: z.string().optional().catch(undefined),
  title: z.string().optional().catch(undefined),
  company: z.string().optional().catch(undefined),
  stage: z.enum(STAGES as [string, ...string[]]).optional().catch(undefined),
  owner: z.string().optional().catch(undefined),
  location: z.string().optional().catch(undefined),
  list: z.string().optional().catch(undefined),
  sort: z.enum(SORTS).optional().catch(undefined),
  dir: z.enum(["asc", "desc"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});
type Search = z.infer<typeof search>;

export const Route = createFileRoute("/contacts")({
  validateSearch: (input) => search.parse(input),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getContactsPage({ data: deps as never }),
  head: () => ({ meta: [{ title: "Contacts" }] }),
  component: Contacts,
});

type Data = Awaited<ReturnType<typeof getContactsPage>>;
type Row = Data["rows"][number];
type Bulk = { kind: "list" | "enroll" | "unlist" };

function filterOnly(s: Search) {
  const { sort: _sort, dir: _dir, page: _page, ...rest } = s;
  return rest;
}

function Contacts() {
  const data = Route.useLoaderData();
  const s = Route.useSearch();
  const navigate = useNavigate({ from: "/contacts" });
  const router = useRouter();
  const [editing, setEditing] = useState<EditableContact | "new" | null>(null);
  const [tasking, setTasking] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [bulk, setBulk] = useState<Bulk | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const activeList = s.list ? data.lists.find((l) => l.id === s.list) : undefined;

  useEffect(() => {
    setSelected(new Set());
    setAllMatching(false);
  }, [JSON.stringify(filterOnly(s))]);

  const update = (change: Partial<Search>) =>
    navigate({ search: (prev) => ({ ...prev, ...change, page: undefined }), replace: true });
  const refresh = () => router.invalidate();

  function sortBy(key: (typeof SORTS)[number]) {
    const dir = s.sort === key && s.dir !== "desc" ? "desc" : "asc";
    navigate({ search: (prev) => ({ ...prev, sort: key, dir, page: undefined }), replace: true });
  }

  const pageIds = data.rows.map((r) => r.id);
  const pageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const selectionCount = allMatching ? data.total : selected.size;
  const target = allMatching
    ? { filter: { ...filterOnly(s) } as never }
    : { contactIds: [...selected] };

  async function runBulk(choice: string) {
    if (!bulk) return;
    setPending(true);
    try {
      if (bulk.kind === "list") {
        const { added } = await addToList({ data: { listId: choice, ...target } });
        setResult(`Added ${added} to the list.`);
      } else if (bulk.kind === "unlist" && s.list) {
        const { removed } = await removeFromList({ data: { listId: s.list, ...target } });
        setResult(`Removed ${removed} from the list.`);
      } else {
        const r = await enroll({ data: { sequenceId: choice, ...target } });
        const parts = [`Enrolled ${r.enrolled}.`];
        if (r.unsubscribed) parts.push(`${r.unsubscribed} skipped: unsubscribed.`);
        if (r.alreadyActive) parts.push(`${r.alreadyActive} already in this sequence.`);
        setResult(parts.join(" "));
      }
      setBulk(null);
      setSelected(new Set());
      setAllMatching(false);
      await refresh();
    } catch (cause) {
      setResult(errorMessage(cause));
      setBulk(null);
    } finally {
      setPending(false);
    }
  }

  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const filtered = Object.values(filterOnly(s)).some(Boolean);

  return (
    <Page>
      <PageHeader
        title="Contacts"
        description={`${data.total} ${data.total === 1 ? "contact" : "contacts"}`}
        actions={
          <Button data-testid="new-contact" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New contact
          </Button>
        }
      />

      {activeList ? (
        <div data-testid="list-banner" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <span>
            List: <span className="font-medium">{activeList.name}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => update({ list: undefined })}>Show all contacts</Button>
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <TextFilter testId="filter-q" placeholder="Name or email" value={s.q} onChange={(q) => update({ q })} />
        <TextFilter testId="filter-title" placeholder="Title" value={s.title} onChange={(title) => update({ title })} />
        <TextFilter testId="filter-company" placeholder="Company" value={s.company} onChange={(company) => update({ company })} />
        <TextFilter testId="filter-location" placeholder="Location" value={s.location} onChange={(location) => update({ location })} />
        <NativeSelect aria-label="Stage" data-testid="filter-stage" value={s.stage ?? ""} onChange={(e) => update({ stage: e.target.value || undefined })} className="w-full">
          <NativeSelectOption value="">Any stage</NativeSelectOption>
          {STAGES.map((stage) => (
            <NativeSelectOption key={stage} value={stage}>{STAGE_LABELS[stage]}</NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Owner" data-testid="filter-owner" value={s.owner ?? ""} onChange={(e) => update({ owner: e.target.value || undefined })} className="w-full">
          <NativeSelectOption value="">Any owner</NativeSelectOption>
          {data.members.map((m) => (
            <NativeSelectOption key={m.id} value={m.id}>{m.email}</NativeSelectOption>
          ))}
        </NativeSelect>
      </div>

      {result ? (
        <Alert data-testid="bulk-result">
          <AlertDescription>{result}</AlertDescription>
        </Alert>
      ) : null}

      {selectionCount > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{selectionCount} selected</span>
          {pageSelected && !allMatching && data.total > data.rows.length ? (
            <Button variant="link" size="sm" onClick={() => setAllMatching(true)}>
              Select all {data.total} matching
            </Button>
          ) : null}
          <Button variant="outline" size="sm" data-testid="bulk-add-to-list" onClick={() => setBulk({ kind: "list" })}>Add to list</Button>
          <Button variant="outline" size="sm" data-testid="bulk-enroll" onClick={() => setBulk({ kind: "enroll" })}>Enroll in sequence</Button>
          {activeList?.canChange ? (
            <Button variant="outline" size="sm" data-testid="bulk-remove-from-list" onClick={() => setBulk({ kind: "unlist" })}>Remove from list</Button>
          ) : null}
        </div>
      ) : null}

      {data.rows.length === 0 ? (
        filtered ? (
          <EmptyState kind="filtered" title="No contacts match these filters" />
        ) : (
          <EmptyState title="No contacts yet" description="Add one and it will appear here." />
        )
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox
                    aria-label="Select this page"
                    data-testid="select-page"
                    checked={pageSelected}
                    onCheckedChange={(checked) => {
                      setAllMatching(false);
                      setSelected(checked ? new Set(pageIds) : new Set());
                    }}
                  />
                </TableHead>
                <SortHead label="Name" sortKey="name" s={s} onSort={sortBy} />
                <SortHead label="Title" sortKey="title" s={s} onSort={sortBy} />
                <SortHead label="Company" sortKey="company" s={s} onSort={sortBy} />
                <SortHead label="Stage" sortKey="stage" s={s} onSort={sortBy} />
                <SortHead label="Location" sortKey="location" s={s} onSort={sortBy} />
                <SortHead label="Owner" sortKey="owner" s={s} onSort={sortBy} />
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.rows.map((row) => (
                <TableRow key={row.id} data-testid="contact-row">
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${fullName(row)}`}
                      data-testid="contact-select"
                      checked={allMatching || selected.has(row.id)}
                      onCheckedChange={(checked) => {
                        setAllMatching(false);
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(row.id);
                          else next.delete(row.id);
                          return next;
                        });
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{fullName(row)}</div>
                    <div className="text-xs text-muted-foreground">{row.email}</div>
                  </TableCell>
                  <TableCell>{row.title}</TableCell>
                  <TableCell>
                    {row.companyId ? (
                      <Link to="/companies/$companyId" params={{ companyId: row.companyId }} className="hover:underline">
                        {row.companyName}
                      </Link>
                    ) : null}
                  </TableCell>
                  <TableCell><StageBadge stage={row.stage} /></TableCell>
                  <TableCell>{row.location}</TableCell>
                  <TableCell className="text-muted-foreground">{row.ownerEmail}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="sm" data-testid="contact-add-task" onClick={() => setTasking(row)}>Task</Button>
                      {row.canChange ? (
                        <>
                          <Button variant="ghost" size="sm" data-testid="contact-edit" onClick={() => setEditing(row)}>Edit</Button>
                          <Button variant="ghost" size="sm" data-testid="contact-delete" onClick={() => setDeleting(row)}>Delete</Button>
                        </>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {pages > 1 ? (
        <div className="flex items-center justify-end gap-2 text-sm">
          <span className="text-muted-foreground">Page {data.page} of {pages}</span>
          <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => navigate({ search: (prev) => ({ ...prev, page: data.page - 1 }) })}>Previous</Button>
          <Button variant="outline" size="sm" disabled={data.page >= pages} onClick={() => navigate({ search: (prev) => ({ ...prev, page: data.page + 1 }) })}>Next</Button>
        </div>
      ) : null}

      {editing ? (
        <ContactDialog
          contact={editing === "new" ? null : editing}
          companies={data.companies}
          members={data.members}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      ) : null}
      {tasking ? (
        <TaskDialog
          contact={{ id: tasking.id, name: fullName(tasking) }}
          onClose={() => setTasking(null)}
          onSaved={() => {
            setTasking(null);
            setResult(`Task added for ${fullName(tasking)}.`);
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteContact
          row={deleting}
          onClose={() => setDeleting(null)}
          onDone={async () => {
            setDeleting(null);
            await refresh();
          }}
        />
      ) : null}
      {bulk ? (
        <BulkDialog
          kind={bulk.kind}
          count={selectionCount}
          lists={data.lists.filter((l) => l.canChange)}
          sequences={data.sequences}
          listName={activeList?.name}
          pending={pending}
          onClose={() => setBulk(null)}
          onConfirm={runBulk}
        />
      ) : null}
    </Page>
  );
}

function SortHead({
  label,
  sortKey,
  s,
  onSort,
}: {
  label: string;
  sortKey: (typeof SORTS)[number];
  s: Search;
  onSort: (key: (typeof SORTS)[number]) => void;
}) {
  const active = s.sort === sortKey;
  const Icon = !active ? ArrowUpDown : s.dir === "desc" ? ArrowDown : ArrowUp;
  return (
    <TableHead>
      <Button variant="ghost" size="xs" className="-ml-2" data-testid={`sort-${sortKey}`} onClick={() => onSort(sortKey)}>
        {label}
        <Icon aria-hidden className={active ? "" : "text-muted-foreground"} />
      </Button>
    </TableHead>
  );
}

function TextFilter({
  testId,
  placeholder,
  value,
  onChange,
}: {
  testId: string;
  placeholder: string;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
}) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  useEffect(() => {
    if (text === (value ?? "")) return;
    const timer = setTimeout(() => onChange(text.trim() || undefined), 250);
    return () => clearTimeout(timer);
  }, [text]);
  return (
    <Input aria-label={placeholder} placeholder={placeholder} data-testid={testId} value={text} onChange={(e) => setText(e.target.value)} />
  );
}

function DeleteContact({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      title={`Delete ${fullName(row)}?`}
      confirmLabel="Delete contact"
      destructive
      pending={pending}
      onClose={onClose}
      onConfirm={async () => {
        setPending(true);
        try {
          await deleteContact({ data: { id: row.id } });
          onDone();
        } catch (cause) {
          setError(errorMessage(cause));
          setPending(false);
        }
      }}
    >
      {error ?? "Their tasks go too, and their active sequences stop."}
    </ConfirmDialog>
  );
}

function BulkDialog({
  kind,
  count,
  lists,
  sequences,
  listName,
  pending,
  onClose,
  onConfirm,
}: {
  kind: Bulk["kind"];
  count: number;
  lists: { id: string; name: string }[];
  sequences: { id: string; name: string }[];
  listName?: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (choice: string) => void;
}) {
  const options = kind === "list" ? lists : kind === "enroll" ? sequences : [];
  const [choice, setChoice] = useState(options[0]?.id ?? "");
  const noun = count === 1 ? "contact" : "contacts";
  const title =
    kind === "list" ? `Add ${count} ${noun} to a list` : kind === "enroll" ? `Enroll ${count} ${noun}` : `Remove ${count} ${noun} from ${listName}`;
  const missing = kind !== "unlist" && options.length === 0;
  return (
    <FormDialog
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button data-testid="bulk-confirm" pending={pending} disabled={missing} onClick={() => onConfirm(choice)}>
            {kind === "list" ? "Add" : kind === "enroll" ? "Enroll" : "Remove"}
          </Button>
        </>
      }
    >
      {kind === "unlist" ? null : missing ? (
        <FormError message={kind === "list" ? "Create a list first." : "Create a sequence of your own first."} />
      ) : (
        <FormRow label={kind === "list" ? "List" : "Sequence"} htmlFor="bulk-choice">
          <NativeSelect id="bulk-choice" data-testid={kind === "list" ? "bulk-list" : "bulk-sequence"} value={choice} onChange={(e) => setChoice(e.target.value)} className="w-full">
            {options.map((o) => (
              <NativeSelectOption key={o.id} value={o.id}>{o.name}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      )}
    </FormDialog>
  );
}
