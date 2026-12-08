import { Link, createFileRoute, notFound, useNavigate, useRouter } from "@tanstack/react-router";
import { ChevronLeft, Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmDialog } from "@/client/components/ConfirmDialog";
import { EmptyState } from "@/client/components/EmptyState";
import { Page } from "@/client/components/AppNav";
import { PageHeader } from "@/client/components/PageHeader";
import { Button } from "@/client/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/client/components/ui/table";
import { CompanyDialog } from "@/client/features/CompanyDialog";
import { ContactDialog } from "@/client/features/ContactDialog";
import { errorMessage, fullName } from "@/client/lib/format";
import { deleteCompany, getCompany } from "@/serverFunctions/companies";
import { getContactsPage } from "@/serverFunctions/contacts";
import { StageBadge } from "@/client/features/StageBadge";

export const Route = createFileRoute("/companies/$companyId")({
  loader: async ({ params }) => {
    const [company, contacts] = await Promise.all([
      getCompany({ data: { id: params.companyId } }),
      getContactsPage({ data: { companyId: params.companyId, sort: "name" } }),
    ]);
    if (!company) throw notFound();
    return { company, contacts };
  },
  head: ({ loaderData }) => ({ meta: loaderData ? [{ title: loaderData.company.name }] : [] }),
  component: CompanyPage,
});

function CompanyPage() {
  const { company, contacts } = Route.useLoaderData();
  const router = useRouter();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const facts = [
    company.domain,
    company.industry,
    company.employees != null ? `${company.employees.toLocaleString("en-US")} employees` : "",
    company.location,
  ].filter(Boolean);

  return (
    <Page>
      <PageHeader
        backLink={
          <Link to="/companies" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" aria-hidden /> Companies
          </Link>
        }
        title={company.name}
        description={facts.join(" · ")}
        actions={
          <>
            <Button variant="outline" onClick={() => setAdding(true)}>
              <Plus aria-hidden /> Add contact
            </Button>
            {company.canChange ? (
              <>
                <Button variant="outline" data-testid="company-edit" onClick={() => setEditing(true)}>Edit</Button>
                <Button variant="destructive" data-testid="company-delete" onClick={() => setDeleting(true)}>Delete</Button>
              </>
            ) : null}
          </>
        }
      />
      {contacts.rows.length === 0 ? (
        <EmptyState title="No contacts at this company yet" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Title</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead>Owner</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {contacts.rows.map((row) => (
                <TableRow key={row.id} data-testid="contact-row">
                  <TableCell>
                    <div className="font-medium">{fullName(row)}</div>
                    <div className="text-xs text-muted-foreground">{row.email}</div>
                  </TableCell>
                  <TableCell>{row.title}</TableCell>
                  <TableCell><StageBadge stage={row.stage} /></TableCell>
                  <TableCell className="text-muted-foreground">{row.ownerEmail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {editing ? (
        <CompanyDialog
          company={company}
          onClose={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false);
            await router.invalidate();
          }}
        />
      ) : null}
      {adding ? (
        <ContactDialog
          contact={null}
          companies={contacts.companies}
          members={contacts.members}
          defaultCompanyId={company.id}
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await router.invalidate();
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={`Delete ${company.name}?`}
          confirmLabel="Delete company"
          destructive
          pending={pending}
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            setPending(true);
            try {
              await deleteCompany({ data: { id: company.id } });
              await navigate({ to: "/companies" });
            } catch (cause) {
              setError(errorMessage(cause));
              setPending(false);
            }
          }}
        >
          {error ?? "Its contacts stay, without a company."}
        </ConfirmDialog>
      ) : null}
    </Page>
  );
}
