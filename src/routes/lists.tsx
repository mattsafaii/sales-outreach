import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { errorMessage } from "@/client/lib/format";
import { createList, deleteList, getLists, renameList } from "@/serverFunctions/lists";

export const Route = createFileRoute("/lists")({
  loader: () => getLists(),
  head: () => ({ meta: [{ title: "Lists" }] }),
  component: Lists,
});

type ListRow = Awaited<ReturnType<typeof getLists>>[number];

function Lists() {
  const lists = Route.useLoaderData();
  const router = useRouter();
  const [editing, setEditing] = useState<ListRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<ListRow | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <Page>
      <PageHeader
        title="Lists"
        actions={
          <Button data-testid="new-list" onClick={() => setEditing("new")}>
            <Plus aria-hidden /> New list
          </Button>
        }
      />
      {lists.length === 0 ? (
        <EmptyState title="No lists yet" description="Create one, then add contacts from the contact table." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Contacts</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="sr-only">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lists.map((list) => (
                <TableRow key={list.id} data-testid="list-row">
                  <TableCell className="font-medium">
                    <Link to="/contacts" search={{ list: list.id }} className="hover:underline">{list.name}</Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums" data-testid="list-count">{list.count}</TableCell>
                  <TableCell className="text-muted-foreground">{list.ownerEmail}</TableCell>
                  <TableCell>
                    {list.canChange ? (
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" data-testid="list-rename" onClick={() => setEditing(list)}>Rename</Button>
                        <Button variant="ghost" size="sm" data-testid="list-delete" onClick={() => setDeleting(list)}>Delete</Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {editing ? (
        <ListDialog
          list={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await router.invalidate();
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          confirmLabel="Delete list"
          destructive
          pending={pending}
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            setPending(true);
            try {
              await deleteList({ data: { id: deleting.id } });
              setDeleting(null);
              await router.invalidate();
            } catch (cause) {
              setError(errorMessage(cause));
            } finally {
              setPending(false);
            }
          }}
        >
          {error ?? "The contacts on it stay."}
        </ConfirmDialog>
      ) : null}
    </Page>
  );
}

function ListDialog({ list, onClose, onSaved }: { list: ListRow | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(list?.name ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      if (list) await renameList({ data: { id: list.id, name } });
      else await createList({ data: { name } });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }
  return (
    <FormDialog
      title={list ? "Rename list" : "New list"}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="list-form" pending={pending} data-testid="list-save">Save</Button>
        </>
      }
    >
      <form id="list-form" onSubmit={save} className="grid gap-3">
        <FormRow label="Name" htmlFor="list-name">
          <Input id="list-name" data-testid="list-name" value={name} onChange={(e) => setName(e.target.value)} />
        </FormRow>
        <FormError message={error} />
      </form>
    </FormDialog>
  );
}
