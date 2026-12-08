import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as lists from "@/server/lists";
import { memberMiddleware } from "./middleware";

export const getLists = createServerFn()
  .middleware([memberMiddleware])
  .handler(({ context }) => lists.listLists(context.user));

export const getList = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => z.object({ id: z.string() }).parse(data))
  .handler(({ data, context }) => lists.getList(context.user, data.id));

export const createList = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => lists.listInput.parse(data))
  .handler(({ data, context }) => lists.createList(context.user, data));

export const renameList = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => lists.renameListInput.parse(data))
  .handler(({ data, context }) => lists.renameList(context.user, data));

export const deleteList = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => z.object({ id: z.string() }).parse(data))
  .handler(({ data, context }) => lists.deleteList(context.user, data.id));

export const addToList = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => lists.membershipInput.parse(data))
  .handler(({ data, context }) => lists.addToList(context.user, data));

export const removeFromList = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => lists.membershipInput.parse(data))
  .handler(({ data, context }) => lists.removeFromList(context.user, data));
