import { createServerFn } from "@tanstack/react-start";
import * as tasks from "@/server/tasks";
import { memberMiddleware } from "./middleware";

export const getTasks = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => tasks.taskFilter.parse(data))
  .handler(({ data, context }) => tasks.listTasks(context.user, data));

export const createTask = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => tasks.taskInput.parse(data))
  .handler(({ data, context }) => tasks.createTask(context.user, data));

export const closeTask = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => tasks.closeTaskInput.parse(data))
  .handler(({ data, context }) => tasks.closeTask(context.user, data));

export const sendTaskEmail = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => tasks.sendTaskInput.parse(data))
  .handler(({ data, context }) => tasks.sendTaskEmail(context.user, data));
