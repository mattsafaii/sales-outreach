// Behavior: every frozen feature's main path, through the packaged release.
import { startRuntime } from "/home/user/oss-new/control/runtime/index.mjs";
import {
  expect, open, createCompany, createContact, contactRow, createList, addTask,
  enableBooking, isoDay,
} from "./lib.mjs";

// A Gateway whose email capability accepts every message and records it.
const FAKE_GATEWAY = `const sent = [];
export default { async fetch(request) {
  const url = new URL(request.url);
  if (url.pathname === "/__sent") return Response.json(sent);
  if (url.pathname.endsWith("/email/send")) {
    sent.push(JSON.parse(await request.text()));
    return Response.json({ messageId: "m" + sent.length, status: "delivered" });
  }
  const code = "integration_not_configured";
  return Response.json({ error: "Service Unavailable", code, message: "Not set up." }, { status: 503, headers: { "x-everyapp-error": code } });
} };`;

const runtime = await startRuntime({
  workers: [{ config: { name: "fake-gateway", compatibilityDate: "2025-01-01", manifest: { mainModule: "gateway.mjs", modules: { "gateway.mjs": { type: "esm", contents: FAKE_GATEWAY } } } } }],
  bindings: { EVERY_APP_GATEWAY: { type: "worker", worker: "fake-gateway" } },
});

async function sentMail() {
  const worker = await runtime.mf.getWorker("fake-gateway");
  return (await worker.fetch("http://gateway/__sent")).json();
}

try {
  await runtime.assertPrivateAccess(["/contacts", "/companies", "/lists", "/sequences", "/tasks", "/meetings"]);

  const page = await (await runtime.context("owner")).newPage();

  // F001: companies and contacts.
  await createCompany(page, { name: "Northwind Freight", domain: "northwindfreight.com", industry: "Logistics", employees: 240, location: "Rotterdam" });
  await runtime.assertBackLink(page);
  await createCompany(page, { name: "Harbor Lane Software", domain: "harborlane.io", industry: "Software", employees: 85, location: "Austin" });
  await createContact(page, { firstName: "Maya", lastName: "Lindqvist", email: "maya@northwindfreight.com", title: "Head of Operations", phone: "+31 10 555 0142", location: "Rotterdam", company: "Northwind Freight" });
  await createContact(page, { firstName: "Daniel", lastName: "Okafor", email: "daniel.okafor@harborlane.io", title: "VP Sales", location: "Austin", company: "Harbor Lane Software" });
  await createContact(page, { firstName: "Priya", lastName: "Raman", email: "priya.raman@harborlane.io", title: "Revenue Operations Lead", location: "Austin", company: "Harbor Lane Software", stage: "interested" });

  // Invalid and duplicate emails are refused.
  await page.getByTestId("new-contact").click();
  await page.getByTestId("contact-first-name").fill("Broken");
  await page.getByTestId("contact-email").fill("not-an-email");
  await page.getByTestId("contact-save").click();
  await expect(page.getByTestId("form-error")).toContainText(/email/i);
  await page.getByTestId("contact-email").fill("MAYA@northwindfreight.com");
  await page.getByTestId("contact-save").click();
  await expect(page.getByTestId("form-error")).toContainText(/already/i);
  await page.keyboard.press("Escape");

  // Filtering, sorting and the company page.
  await page.getByTestId("filter-title").fill("VP");
  await expect(page.getByTestId("contact-row")).toHaveCount(1);
  await expect(contactRow(page, "daniel.okafor@harborlane.io")).toBeVisible();
  await page.getByTestId("filter-title").fill("");
  await page.getByTestId("filter-stage").selectOption("interested");
  await expect(page.getByTestId("contact-row")).toHaveCount(1);
  await page.getByTestId("filter-stage").selectOption("");
  await page.getByTestId("filter-location").fill("Austin");
  await expect(page.getByTestId("contact-row")).toHaveCount(2);
  await page.getByTestId("filter-location").fill("");
  await page.getByTestId("filter-company").fill("Northwind");
  await expect(page.getByTestId("contact-row")).toHaveCount(1);
  await page.getByTestId("filter-company").fill("");
  await page.getByTestId("filter-q").fill("Okafor");
  await expect(page.getByTestId("contact-row")).toHaveCount(1);
  await page.getByTestId("filter-q").fill("");
  await expect(page.getByTestId("contact-row")).toHaveCount(3);
  await page.getByTestId("sort-name").click();
  await expect(page.getByTestId("contact-row").first()).toContainText("Daniel");
  await page.getByTestId("sort-name").click();
  await expect(page.getByTestId("contact-row").first()).toContainText("Priya");

  // Edit one contact.
  await contactRow(page, "priya.raman@harborlane.io").getByTestId("contact-edit").click();
  await page.getByTestId("contact-title").fill("Director of Revenue Operations");
  await page.getByTestId("contact-save").click();
  await expect(contactRow(page, "priya.raman@harborlane.io")).toContainText("Director of Revenue Operations");

  await open(page, "/companies", "Companies");
  await page.getByTestId("company-row").filter({ hasText: "Harbor Lane Software" }).getByRole("link").first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Harbor Lane Software" })).toBeVisible();
  await expect(page.getByTestId("contact-row")).toHaveCount(2);

  // F002: a list filled in bulk from a filtered selection.
  await createList(page, "Q3 logistics and software prospects");
  await open(page, "/contacts", "Contacts");
  await page.getByTestId("filter-stage").selectOption("new");
  await expect(page.getByTestId("contact-row")).toHaveCount(2);
  await page.getByTestId("select-page").check();
  await page.getByTestId("bulk-add-to-list").click();
  await page.getByTestId("bulk-list").selectOption({ label: "Q3 logistics and software prospects" });
  await page.getByTestId("bulk-confirm").click();
  await expect(page.getByTestId("bulk-confirm")).toBeHidden();
  await open(page, "/lists", "Lists");
  const listRow = page.getByTestId("list-row").filter({ hasText: "Q3 logistics and software prospects" });
  await expect(listRow.getByTestId("list-count")).toHaveText("2");
  await listRow.getByRole("link").first().click();
  await expect(page.getByTestId("contact-row")).toHaveCount(2);
  await expect(page.getByTestId("list-banner")).toContainText("Q3 logistics and software prospects");

  // F003: a sequence with an automatic email and a call step.
  await open(page, "/sequences", "Sequences");
  await page.getByTestId("new-sequence").click();
  await page.getByTestId("sequence-name").fill("Logistics intro");
  await page.getByTestId("sequence-save").click();
  await expect(page.getByRole("heading", { level: 1, name: "Logistics intro" })).toBeVisible();
  await page.getByTestId("add-step").click();
  await page.getByTestId("step-type").selectOption("auto_email");
  await page.getByTestId("step-wait").fill("0");
  await page.getByTestId("step-subject").fill("Shipping visibility at {{company}}");
  await page.getByTestId("step-body").fill("Hi {{first_name}},\n\nTeams with a {{title}} often ask how to see every shipment in one place. Worth a short call next week?");
  await page.getByTestId("step-save").click();
  await expect(page.getByTestId("step-row")).toHaveCount(1);
  await page.getByTestId("add-step").click();
  await page.getByTestId("step-type").selectOption("call");
  await page.getByTestId("step-wait").fill("0");
  await page.getByTestId("step-note").fill("Follow up on the email by phone");
  await page.getByTestId("step-save").click();
  await expect(page.getByTestId("step-row")).toHaveCount(2);
  const sequenceUrl = page.url();

  await page.getByTestId("enroll-list").selectOption({ label: "Q3 logistics and software prospects" });
  await page.getByTestId("enroll-list-confirm").click();
  await expect(page.getByTestId("count-enrolled")).toHaveText("2");
  await expect(page.getByTestId("count-active")).toHaveText("2");

  // Enrolling the same list again adds nobody: one active run per contact.
  await page.getByTestId("enroll-list").selectOption({ label: "Q3 logistics and software prospects" });
  await page.getByTestId("enroll-list-confirm").click();
  await expect(page.getByTestId("enroll-result")).toBeVisible();
  await expect(page.getByTestId("count-enrolled")).toHaveText("2");

  // Pausing holds the runs.
  await page.getByTestId("sequence-status-toggle").click();
  await expect(page.getByTestId("sequence-status")).toHaveText(/paused/i);
  await runtime.scheduled("* * * * *");
  expect(await sentMail()).toHaveLength(0);
  await page.getByTestId("sequence-status-toggle").click();
  await expect(page.getByTestId("sequence-status")).toHaveText(/active/i);

  // The cron sends the automatic email with merge fields and an unsubscribe link.
  await runtime.scheduled("* * * * *");
  let mail = await sentMail();
  expect(mail).toHaveLength(2);
  const toMaya = mail.find((m) => JSON.stringify(m.to).includes("maya@northwindfreight.com"));
  expect(toMaya.subject).toBe("Shipping visibility at Northwind Freight");
  expect(toMaya.text).toContain("Hi Maya,");
  expect(toMaya.text).toContain("Head of Operations");
  const unsubscribe = toMaya.text.match(/https?:\/\/[^\s]+\/u\/[A-Za-z0-9_-]+/)?.[0];
  expect(unsubscribe).toBeTruthy();
  expect(new URL(unsubscribe).hostname).toBe(runtime.hostname);
  await page.goto(sequenceUrl);
  await expect(page.getByTestId("activity-row")).toHaveCount(2);
  await expect(page.getByTestId("activity-row").filter({ hasText: "maya@northwindfreight.com" })).toContainText("Shipping visibility at Northwind Freight");

  // The call step becomes a task in the owner's queue.
  await runtime.scheduled("* * * * *");
  await open(page, "/tasks", "Tasks");
  await page.getByTestId("tasks-filter-all").click();
  await expect(page.getByTestId("task-row").filter({ hasText: "Maya Lindqvist" })).toContainText(/call/i);
  await expect(page.getByTestId("task-row").filter({ hasText: "Daniel Okafor" })).toBeVisible();

  // F004: completing a sequence task finishes the run.
  await page.getByTestId("task-row").filter({ hasText: "Maya Lindqvist" }).getByTestId("task-done").click();
  await expect(page.getByTestId("task-row").filter({ hasText: "Maya Lindqvist" })).toHaveCount(0);

  // A reply stops Daniel's run.
  await page.goto(sequenceUrl);
  await expect(page.getByTestId("count-finished")).toHaveText("1");
  await page.getByTestId("run-row").filter({ hasText: "Daniel Okafor" }).getByTestId("run-mark-replied").click();
  await expect(page.getByTestId("count-replied")).toHaveText("1");
  await expect(page.getByTestId("count-active")).toHaveText("0");

  // A hand-made manual email task opens a prefilled draft and sends it.
  await addTask(page, "priya.raman@harborlane.io", { type: "manual_email", due: isoDay(0), priority: "high", note: "Send the pilot proposal" });
  await addTask(page, "maya@northwindfreight.com", { type: "call", due: isoDay(3), priority: "low", note: "Check in after the pilot" });
  await addTask(page, "daniel.okafor@harborlane.io", { type: "task", due: isoDay(-2), priority: "medium", note: "Update the account notes" });
  await open(page, "/tasks", "Tasks");
  await page.getByTestId("tasks-filter-today").click();
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await page.getByTestId("tasks-filter-overdue").click();
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await expect(page.getByTestId("task-row")).toContainText("Update the account notes");
  await page.getByTestId("tasks-filter-upcoming").click();
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await expect(page.getByTestId("task-row")).toContainText("Check in after the pilot");
  await page.getByTestId("tasks-filter-all").click();
  await page.getByTestId("task-type-filter").selectOption("manual_email");
  await expect(page.getByTestId("task-row")).toHaveCount(1);
  await page.getByTestId("task-row").getByTestId("task-send").click();
  await expect(page.getByTestId("draft-body")).toHaveValue(/Hi Priya/);
  await page.getByTestId("draft-subject").fill("Pilot proposal for Harbor Lane Software");
  await page.getByTestId("draft-send").click();
  await expect(page.getByTestId("task-row")).toHaveCount(0);
  mail = await sentMail();
  expect(mail.some((m) => m.subject === "Pilot proposal for Harbor Lane Software" && JSON.stringify(m.to).includes("priya.raman@harborlane.io"))).toBe(true);
  await page.getByTestId("task-type-filter").selectOption("");
  await page.getByTestId("task-row").filter({ hasText: "Update the account notes" }).getByTestId("task-skip").click();
  await expect(page.getByTestId("task-row").filter({ hasText: "Update the account notes" })).toHaveCount(0);

  // Unsubscribing from the email's link blocks further enrollment and email.
  const visitor = await (await runtime.context(null)).newPage();
  await visitor.goto(new URL(unsubscribe).pathname);
  await visitor.getByTestId("unsubscribe-confirm").click();
  await expect(visitor.getByTestId("unsubscribed")).toBeVisible();
  await open(page, "/contacts", "Contacts");
  await expect(contactRow(page, "maya@northwindfreight.com")).toContainText(/unsubscribed/i);
  await contactRow(page, "maya@northwindfreight.com").getByTestId("contact-select").check();
  await page.getByTestId("bulk-enroll").click();
  await page.getByTestId("bulk-sequence").selectOption({ label: "Logistics intro" });
  await page.getByTestId("bulk-confirm").click();
  await expect(page.getByTestId("bulk-result")).toContainText(/unsubscribed/i);

  // F005: the public booking page.
  await enableBooking(page, { slug: "jordan-rivera", displayName: "Jordan Rivera", title: "Intro call", duration: 30, timezone: "UTC", noticeHours: 1 });
  const slotsResponse = await runtime.fetch("/book/jordan-rivera/slots");
  expect(slotsResponse.status).toBe(200);
  const slotsBody = await slotsResponse.json();
  expect(slotsBody.displayName).toBe("Jordan Rivera");
  expect(slotsBody.title).toBe("Intro call");
  expect(slotsBody.slots.length).toBeGreaterThan(0);
  expect(JSON.stringify(slotsBody)).not.toContain("@");
  const reserve = (start, email) => runtime.fetch("/book/jordan-rivera/reserve", {
    method: "POST",
    headers: { "content-type": "application/json", origin: `https://${runtime.hostname}` },
    body: JSON.stringify({ start, name: "Elena Marsh", email, note: "Interested in the pilot" }),
  });
  const first = await reserve(slotsBody.slots[0], "elena.marsh@brightpath.co");
  expect(first.status).toBe(201);
  const again = await reserve(slotsBody.slots[0], "someone.else@brightpath.co");
  expect(again.status).toBe(409);
  const after = await (await runtime.fetch("/book/jordan-rivera/slots")).json();
  expect(after.slots).not.toContain(slotsBody.slots[0]);
  expect((await runtime.fetch("/book/nobody-here/slots")).status).toBe(404);

  await visitor.goto("/book/jordan-rivera");
  await expect(visitor.getByText("Jordan Rivera")).toBeVisible();
  await visitor.getByTestId("slot").first().click();
  await visitor.getByTestId("book-name").fill("Daniel Okafor");
  await visitor.getByTestId("book-email").fill("daniel.okafor@harborlane.io");
  await visitor.getByTestId("book-submit").click();
  await expect(visitor.getByTestId("book-confirmed")).toBeVisible();
  mail = await sentMail();
  expect(mail.filter((m) => JSON.stringify(m.to).includes("elena.marsh@brightpath.co"))).toHaveLength(1);

  await open(page, "/meetings", "Meetings");
  await expect(page.getByTestId("meeting-row")).toHaveCount(2);
  const elena = page.getByTestId("meeting-row").filter({ hasText: "Elena Marsh" });
  await elena.getByTestId("meeting-cancel").click();
  await page.getByRole("button", { name: "Cancel meeting" }).click();
  await expect(elena).toContainText(/cancelled/i);
  mail = await sentMail();
  expect(mail.filter((m) => JSON.stringify(m.to).includes("elena.marsh@brightpath.co"))).toHaveLength(2);
  await open(page, "/contacts", "Contacts");
  await expect(contactRow(page, "elena.marsh@brightpath.co")).toBeVisible();

  // The journey's result: the sequence with its counts and sent mail.
  await page.goto(sequenceUrl);
  await expect(page.getByTestId("activity-row")).toHaveCount(2);
  await runtime.assertBackLink(page);
  await runtime.screenshot(page);

  // Phone-sized smoke.
  const phone = await (await runtime.context("member", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await open(phone, "/contacts", "Contacts");
  await expect(contactRow(phone, "maya@northwindfreight.com")).toBeVisible();
  await open(phone, "/tasks", "Tasks");
  console.log("behavior: ok");
} finally {
  await runtime.close();
}
