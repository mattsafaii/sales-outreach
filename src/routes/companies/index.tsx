import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/client/components/EmptyState";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Button } from "@/client/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { CompanyDialog } from "@/client/features/CompanyDialog";
import { getCompanies } from "@/serverFunctions/companies";

export const Route = createFileRoute("/companies/")({
  loader: () => getCompanies(),
  head: () => ({ meta: [{ title: "Companies" }] }),
  component: Companies,
});

function Companies() {
  const companies = Route.useLoaderData();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  return (
    <Page>
      <PageHeader
        title="Companies"
        actions={
          <Button data-testid="new-company" onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New company
          </Button>
        }
      />
      {companies.length === 0 ? (
        <EmptyState title="No companies yet" description="Add one and link contacts to it." />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Domain</TableHead>
                <TableHead>Industry</TableHead>
                <TableHead className="text-right">Employees</TableHead>
                <TableHead>Location</TableHead>
                <TableHead className="text-right">Contacts</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((c) => (
                <TableRow key={c.id} data-testid="company-row">
                  <TableCell className="font-medium">
                    <Link to="/companies/$companyId" params={{ companyId: c.id }} className="hover:underline">
                      {c.name}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{c.domain}</TableCell>
                  <TableCell>{c.industry}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.employees?.toLocaleString("en-US")}</TableCell>
                  <TableCell>{c.location}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.contactCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {creating ? (
        <CompanyDialog
          company={null}
          onClose={() => setCreating(false)}
          onSaved={async () => {
            setCreating(false);
            await router.invalidate();
          }}
        />
      ) : null}
    </Page>
  );
}
