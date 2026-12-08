import { useState } from "react";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { STAGE_LABELS, errorMessage } from "@/client/lib/format";
import { createContact, updateContact } from "@/serverFunctions/contacts";

export interface EditableContact {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string;
  phone: string;
  location: string;
  companyId: string | null;
  stage: keyof typeof STAGE_LABELS;
  ownerId: string;
}

export function ContactDialog({
  contact,
  companies,
  members,
  defaultCompanyId,
  onClose,
  onSaved,
}: {
  contact: EditableContact | null;
  companies: { id: string; name: string }[];
  members: { id: string; email: string }[];
  defaultCompanyId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    firstName: contact?.firstName ?? "",
    lastName: contact?.lastName ?? "",
    email: contact?.email ?? "",
    title: contact?.title ?? "",
    phone: contact?.phone ?? "",
    location: contact?.location ?? "",
    companyId: contact?.companyId ?? defaultCompanyId ?? "",
    stage: contact?.stage ?? "new",
    ownerId: contact?.ownerId ?? "",
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const { ownerId, stage, ...fields } = form;
      const data = { ...fields, stage: stage as EditableContact["stage"], companyId: form.companyId || null };
      if (contact) await updateContact({ data: { ...data, id: contact.id, ownerId } });
      else await createContact({ data });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  const text = (field: "firstName" | "lastName" | "email" | "title" | "phone" | "location", label: string, testId: string, type = "text") => (
    <FormRow label={label} htmlFor={testId}>
      <Input id={testId} data-testid={testId} type={type} value={form[field]} onChange={set(field)} />
    </FormRow>
  );

  return (
    <FormDialog
      title={contact ? "Edit contact" : "New contact"}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="contact-form" pending={pending} data-testid="contact-save">
            Save
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={save} noValidate className="grid gap-3 sm:grid-cols-2">
        {text("firstName", "First name", "contact-first-name")}
        {text("lastName", "Last name", "contact-last-name")}
        <div className="sm:col-span-2">{text("email", "Email", "contact-email", "email")}</div>
        {text("title", "Title", "contact-title")}
        {text("phone", "Phone", "contact-phone", "tel")}
        {text("location", "Location", "contact-location")}
        <FormRow label="Company" htmlFor="contact-company">
          <NativeSelect id="contact-company" data-testid="contact-company" value={form.companyId} onChange={set("companyId")} className="w-full">
            <NativeSelectOption value="">None</NativeSelectOption>
            {companies.map((c) => (
              <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow label="Stage" htmlFor="contact-stage">
          <NativeSelect id="contact-stage" data-testid="contact-stage" value={form.stage} onChange={set("stage")} className="w-full" disabled={form.stage === "unsubscribed" && contact?.stage === "unsubscribed"}>
            {Object.entries(STAGE_LABELS).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
        {contact ? (
          <FormRow label="Owner" htmlFor="contact-owner">
            <NativeSelect id="contact-owner" data-testid="contact-owner" value={form.ownerId} onChange={set("ownerId")} className="w-full">
              {members.map((m) => (
                <NativeSelectOption key={m.id} value={m.id}>{m.email}</NativeSelectOption>
              ))}
            </NativeSelect>
          </FormRow>
        ) : null}
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </FormDialog>
  );
}
