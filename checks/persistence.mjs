// Persistence: records written through the app survive a restart.
import { startRuntime } from "/home/user/oss-new/control/runtime/index.mjs";
import { expect, open, createContact, contactRow, createList, enableBooking } from "./lib.mjs";

const runtime = await startRuntime();
try {
  let page = await (await runtime.context("owner")).newPage();
  await createContact(page, { firstName: "Aiko", lastName: "Tanaka", email: "aiko.tanaka@saltmarsh.jp", title: "Head of Procurement", location: "Osaka" });
  await createList(page, "Procurement leads");
  await open(page, "/sequences", "Sequences");
  await page.getByTestId("new-sequence").click();
  await page.getByTestId("sequence-name").fill("Procurement follow-up");
  await page.getByTestId("sequence-save").click();
  await expect(page.getByRole("heading", { level: 1, name: "Procurement follow-up" })).toBeVisible();
  await enableBooking(page, { slug: "aiko-intro", displayName: "Ren Ito", title: "Planning call", duration: 60, timezone: "UTC", noticeHours: 1 });
  const slots = await (await runtime.fetch("/book/aiko-intro/slots")).json();
  const booked = await runtime.fetch("/book/aiko-intro/reserve", {
    method: "POST",
    headers: { "content-type": "application/json", origin: `https://${runtime.hostname}` },
    body: JSON.stringify({ start: slots.slots[0], name: "Mara Quinn", email: "mara.quinn@fieldnote.org" }),
  });
  expect(booked.status).toBe(201);

  await runtime.restart();

  page = await (await runtime.context("owner")).newPage();
  await open(page, "/contacts", "Contacts");
  await expect(contactRow(page, "aiko.tanaka@saltmarsh.jp")).toContainText("Head of Procurement");
  await expect(contactRow(page, "mara.quinn@fieldnote.org")).toBeVisible();
  await open(page, "/lists", "Lists");
  await expect(page.getByTestId("list-row").filter({ hasText: "Procurement leads" })).toBeVisible();
  await open(page, "/sequences", "Sequences");
  await expect(page.getByTestId("sequence-row").filter({ hasText: "Procurement follow-up" })).toBeVisible();
  await open(page, "/meetings", "Meetings");
  await expect(page.getByTestId("meeting-row").filter({ hasText: "Mara Quinn" })).toBeVisible();
  const again = await (await runtime.fetch("/book/aiko-intro/slots")).json();
  expect(again.slots).not.toContain(slots.slots[0]);
  console.log("persistence: ok");
} finally {
  await runtime.close();
}
