import { useState } from "react";
import { FormDialog } from "@/client/components/FormDialog";
import { FormError, FormRow } from "@/client/components/FormRow";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/client/components/ui/native-select";
import { Textarea } from "@/client/components/ui/textarea";
import { TASK_LABELS, errorMessage, localToday } from "@/client/lib/format";
import { createTask } from "@/serverFunctions/tasks";

export function TaskDialog({
  contact,
  onClose,
  onSaved,
}: {
  contact: { id: string; name: string };
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState<keyof typeof TASK_LABELS>("call");
  const [dueDate, setDueDate] = useState(localToday());
  const [priority, setPriority] = useState<"high" | "medium" | "low">("medium");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await createTask({ data: { contactId: contact.id, type, dueDate, priority, note } });
      onSaved();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      title={`Task for ${contact.name}`}
      onClose={onClose}
      actions={
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" form="task-form" pending={pending} data-testid="task-save">Add task</Button>
        </>
      }
    >
      <form id="task-form" onSubmit={save} className="grid gap-3 sm:grid-cols-3">
        <FormRow label="Type" htmlFor="task-type">
          <NativeSelect id="task-type" data-testid="task-type" value={type} onChange={(e) => setType(e.target.value as typeof type)} className="w-full">
            {Object.entries(TASK_LABELS).map(([value, label]) => (
              <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow label="Due" htmlFor="task-due">
          <Input id="task-due" data-testid="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </FormRow>
        <FormRow label="Priority" htmlFor="task-priority">
          <NativeSelect id="task-priority" data-testid="task-priority" value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className="w-full">
            <NativeSelectOption value="high">High</NativeSelectOption>
            <NativeSelectOption value="medium">Medium</NativeSelectOption>
            <NativeSelectOption value="low">Low</NativeSelectOption>
          </NativeSelect>
        </FormRow>
        <div className="sm:col-span-3">
          <FormRow label="Note" htmlFor="task-note">
            <Textarea id="task-note" data-testid="task-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} />
          </FormRow>
        </div>
        <div className="sm:col-span-3"><FormError message={error} /></div>
      </form>
    </FormDialog>
  );
}
