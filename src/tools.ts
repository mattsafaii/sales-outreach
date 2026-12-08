// The app's tools for AI clients. The Gateway serves them at /mcp and calls
// each with the signed-in member; they use the same queries as the pages.
import { defineTools } from "@every-app/sdk/server";
import { z } from "zod";
import { rememberMember } from "@/server/actor";
import { contactFilter, listContacts } from "@/server/contacts";
import { listTasks } from "@/server/tasks";

export const tools = defineTools({
  search_contacts: {
    description:
      "Search the shared contact book by name or email, title, company, stage or location. Returns up to 25 contacts per page.",
    risk: "read",
    input: contactFilter.omit({ owner: true, list: true, companyId: true }).strict(),
    handler: async (input, { user }) => {
      await rememberMember(user);
      const { rows, total } = await listContacts(user, input);
      return {
        total,
        contacts: rows.map((c) => ({
          name: `${c.firstName} ${c.lastName}`.trim(),
          email: c.email,
          title: c.title,
          company: c.companyName,
          stage: c.stage,
          location: c.location,
          owner: c.ownerEmail,
        })),
      };
    },
  },
  list_my_tasks: {
    description: "List the caller's open tasks, soonest first.",
    risk: "read",
    input: z
      .object({ when: z.enum(["all", "today", "overdue", "upcoming"]).default("all") })
      .strict(),
    handler: async (input, { user }) => {
      const today = new Date().toISOString().slice(0, 10);
      const { tasks } = await listTasks(user, { when: input.when, scope: "mine", today });
      return tasks.map((t) => ({
        type: t.type,
        due: t.dueDate,
        priority: t.priority,
        note: t.note,
        contact: { name: `${t.firstName} ${t.lastName}`.trim(), email: t.email },
      }));
    },
  },
});
