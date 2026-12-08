import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Badge } from "@/client/components/ui/badge";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { errorMessage } from "@/client/lib/format";
import { createSequence, getSequences } from "@/serverFunctions/sequences";

export const Route = createFileRoute("/sequences/")({
  loader: () => getSequences(),
  head: () => ({ meta: [{ title: "Sequences" }] }),
  component: Sequences,
});

function Sequences() {
  const sequences = Route.useLoaderData();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { id } = await createSequence({ data: { name } });
      await navigate({ to: "/sequences/$sequenceId", params: { sequenceId: id } });
    } catch (cause) {
      setError(errorMessage(cause));
      setPending(false);
    }
  }

  return (
    <Page>
      <PageHeader
        title="Sequences"
        actions={
          <Button data-testid="new-sequence" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New sequence
          </Button>
        }
      />
      {sequences.length === 0 ? (
        <EmptyState title="No sequences yet" description="Create one, add its steps, then enroll contacts." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Steps</TableHead>
                <TableHead className="text-right">Active</TableHead>
                <TableHead className="text-right">Enrolled</TableHead>
                <TableHead>Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sequences.map((s) => (
                <TableRow key={s.id} data-testid="sequence-row">
                  <TableCell className="font-medium">
                    <Link to="/sequences/$sequenceId" params={{ sequenceId: s.id }} className="hover:underline">{s.name}</Link>
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.status === "active" ? "success" : "secondary"}>{s.status === "active" ? "Active" : "Paused"}</Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s.steps}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.active}</TableCell>
                  <TableCell className="text-right tabular-nums">{s.enrolled}</TableCell>
                  <TableCell className="text-muted-foreground">{s.ownerEmail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {creating ? (
        <FormDialog
          title="New sequence"
          onClose={() => setCreating(false)}
          actions={
            <>
              <Button variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
              <Button type="submit" form="sequence-form" pending={pending} data-testid="sequence-save">Create</Button>
            </>
          }
        >
          <form id="sequence-form" onSubmit={save} className="grid gap-3">
            <FormRow label="Name" htmlFor="sequence-name">
              <Input id="sequence-name" data-testid="sequence-name" value={name} onChange={(e) => setName(e.target.value)} />
            </FormRow>
            <FormError message={error} />
          </form>
        </FormDialog>
      ) : null}
    </Page>
  );
}
