import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { listOptions } from "@/server/lists";
import * as sequences from "@/server/sequences";
import { memberMiddleware } from "./middleware";

const idInput = z.object({ id: z.string() });

export const getSequences = createServerFn()
  .middleware([memberMiddleware])
  .handler(({ context }) => sequences.listSequences(context.user));

export const getSequence = createServerFn()
  .middleware([memberMiddleware])
  .validator((data: unknown) => idInput.parse(data))
  .handler(async ({ data, context }) => {
    const [detail, lists] = await Promise.all([
      sequences.getSequence(context.user, data.id),
      listOptions(context.user),
    ]);
    return detail ? { ...detail, lists } : null;
  });

export const createSequence = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.sequenceInput.parse(data))
  .handler(({ data, context }) => sequences.createSequence(context.user, data));

export const renameSequence = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.renameSequenceInput.parse(data))
  .handler(({ data, context }) => sequences.renameSequence(context.user, data));

export const setSequenceStatus = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.statusInput.parse(data))
  .handler(({ data, context }) => sequences.setStatus(context.user, data));

export const deleteSequence = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => idInput.parse(data))
  .handler(({ data, context }) => sequences.deleteSequence(context.user, data.id));

export const addStep = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.stepInput.parse(data))
  .handler(({ data, context }) => sequences.addStep(context.user, data));

export const updateStep = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.updateStepInput.parse(data))
  .handler(({ data, context }) => sequences.updateStep(context.user, data));

export const deleteStep = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => idInput.parse(data))
  .handler(({ data, context }) => sequences.deleteStep(context.user, data.id));

export const moveStep = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.moveStepInput.parse(data))
  .handler(({ data, context }) => sequences.moveStep(context.user, data));

export const enroll = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.enrollInput.parse(data))
  .handler(({ data, context }) =>
    // Links in the mail the cron sends later point back at this address.
    sequences.enroll(context.user, data, new URL(getRequest().url).origin),
  );

export const markReplied = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.runInput.parse(data))
  .handler(({ data, context }) => sequences.markReplied(context.user, data));

export const removeRun = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => sequences.runInput.parse(data))
  .handler(({ data, context }) => sequences.removeRun(context.user, data));
