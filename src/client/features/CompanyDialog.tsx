import { useState } from "react";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { errorMessage } from "@/client/lib/format";
import { createCompany, updateCompany } from "@/serverFunctions/companies";

export interface EditableCompany {
  id: string;
  name: string;
  domain: string;
  industry: string;
  employees: number | null;
  location: string;
}

export function CompanyDialog({
  company,
  onClose,
  onSaved,
}: {
  company: EditableCompany | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: company?.name ?? "",
    domain: company?.domain ?? "",
    industry: company?.industry ?? "",
    employees: company?.employees == null ? "" : String(company.employees),
    location: company?.location ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const employees = form.employees.trim() === "" ? null : Number(form.employees);
    if (employees !== null && (!Number.isInteger(employees) || employees < 0)) {
      setError("Employees must be a whole number.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const data = { ...form, employees };
      if (company) await updateCompany({ data: { ...data, id: company.id } });
      else await createCompany({ data });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  const field = (key: keyof typeof form, label: string, inputMode?: "numeric") => (
    <FormRow label={label} htmlFor={`company-${key}`}>
      <Input
        id={`company-${key}`}
        data-testid={`company-${key}`}
        inputMode={inputMode}
        value={form[key]}
        onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
      />
    </FormRow>
  );

  return (
    <FormDialog
      title={company ? "Edit company" : "New company"}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="company-form" pending={pending} data-testid="company-save">Save</Button>
        </>
      }
    >
      <form id="company-form" onSubmit={save} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">{field("name", "Name")}</div>
        {field("domain", "Domain")}
        {field("industry", "Industry")}
        {field("employees", "Employees", "numeric")}
        {field("location", "Location")}
        <div className="sm:col-span-2"><FormError message={error} /></div>
      </form>
    </FormDialog>
  );
}
