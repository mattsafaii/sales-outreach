import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { admin, listMembers } from "@/server/actor";
import * as companies from "@/server/companies";
import * as contacts from "@/server/contacts";
import { listOptions } from "@/server/lists";
import { sequenceOptions } from "@/server/sequences";
import { memberMiddleware } from "./middleware";

export const getContactsPage = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.contactFilter.parse(data))
  .handler(async ({ data, context: { user } }) => {
    const [result, companyOptions, members, lists, sequences] = await Promise.all([
      contacts.listContacts(user, data),
      companies.companyOptions(user),
      listMembers(user),
      listOptions(user),
      sequenceOptions(user),
    ]);
    return {
      ...result,
      companies: companyOptions,
      members,
      lists: lists.map((l) => ({ id: l.id, name: l.name, canChange: l.ownerId === user.id || admin(user) })),
      sequences,
      me: user.id,
      isAdmin: admin(user),
    };
  });

export const createContact = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.contactInput.parse(data))
  .handler(({ data, context }) => contacts.createContact(context.user, data));

export const updateContact = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => contacts.updateContactInput.parse(data))
  .handler(({ data, context }) => contacts.updateContact(context.user, data));

export const deleteContact = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => z.object({ id: z.string() }).parse(data))
  .handler(({ data, context }) => contacts.deleteContact(context.user, data.id));
