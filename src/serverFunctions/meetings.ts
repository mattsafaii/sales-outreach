import { createServerFn } from "@tanstack/react-start";
import * as booking from "@/server/booking";
import { memberMiddleware } from "./middleware";

export const getMeetingsPage = createServerFn()
  .middleware([memberMiddleware])
  .handler(async ({ context }) => {
    const [page, meetings] = await Promise.all([
      booking.getMyBooking(context.user),
      booking.listMeetings(context.user),
    ]);
    return { page, ...meetings };
  });

export const saveBooking = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => booking.bookingInput.parse(data))
  .handler(({ data, context }) => booking.saveBooking(context.user, data));

export const cancelMeeting = createServerFn({ method: "POST" })
  .middleware([memberMiddleware])
  .validator((data: unknown) => booking.cancelInput.parse(data))
  .handler(({ data, context }) => booking.cancelMeeting(context.user, data));
