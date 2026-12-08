// Authorization: private paths, public routes, ownership and admin rules, no sign-in of the app's own.
import { startRuntime } from "/home/user/oss-new/control/runtime/index.mjs";
import {
  expect, open, createContact, contactRow, createList, addTask, enableBooking,
  captureServerCall, replay, isoDay,
} from "./lib.mjs";

// A server function that throws answers with its error serialized, not a result.
function expectRefused(response, message) {
  expect(response.status >= 400 || response.text.includes("$TSR/Error")).toBe(true);
  expect(response.text).toMatch(message);
}

const runtime = await startRuntime();
try {
  const privatePaths = ["/", "/contacts", "/companies", "/lists", "/sequences", "/tasks", "/meetings"];
  await runtime.assertPrivateAccess(privatePaths.filter((path) => path !== "/"));
  for (const path of privatePaths) {
    expect((await runtime.fetch(path)).status).not.toBe(200);
    expect((await runtime.fetch(path, { role: "outsider" })).status).not.toBe(200);
  }

  // No sign-in page of the app's own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/logout", "/auth/login"]) {
    const response = await runtime.fetch(path, { role: "member" });
    expect(response.status).toBe(404);
    expect(await response.text()).not.toMatch(/type="password"/);
  }

  const owner = await (await runtime.context("owner")).newPage();
  const member = await (await runtime.context("member")).newPage();

  // The owner (an admin) keeps a contact, a list, a task and a sequence.
  await createContact(owner, { firstName: "Tomas", lastName: "Varga", email: "tomas.varga@keelwater.com", title: "COO", location: "Budapest" });
  await contactRow(owner, "tomas.varga@keelwater.com").getByTestId("contact-edit").click();
  await owner.getByTestId("contact-title").fill("Chief Operating Officer");
  const editContact = await captureServerCall(owner, () => owner.getByTestId("contact-save").click());
  await contactRow(owner, "tomas.varga@keelwater.com").getByTestId("contact-edit").click();
  await owner.getByTestId("contact-title").fill("COO and co-founder");
  await owner.getByTestId("contact-save").click();
  await expect(contactRow(owner, "tomas.varga@keelwater.com")).toContainText("COO and co-founder");

  await createList(owner, "Owner's shortlist");
  await owner.getByTestId("list-row").filter({ hasText: "Owner's shortlist" }).getByTestId("list-rename").click();
  await owner.getByTestId("list-name").fill("Owner's shortlist (EU)");
  const renameList = await captureServerCall(owner, () => owner.getByTestId("list-save").click());
  await expect(owner.getByTestId("list-row").filter({ hasText: "Owner's shortlist (EU)" })).toBeVisible();
  await owner.getByTestId("list-row").filter({ hasText: "Owner's shortlist (EU)" }).getByTestId("list-rename").click();
  await owner.getByTestId("list-name").fill("Owner's final shortlist");
  await owner.getByTestId("list-save").click();
  await expect(owner.getByTestId("list-row").filter({ hasText: "Owner's final shortlist" })).toBeVisible();

  await addTask(owner, "tomas.varga@keelwater.com", { type: "call", due: isoDay(0), note: "Owner's private call" });
  await addTask(owner, "tomas.varga@keelwater.com", { type: "task", due: isoDay(1), note: "Owner's second task" });
  await open(owner, "/tasks", "Tasks");
  await owner.getByTestId("tasks-filter-all").click();
  const completeTask = await captureServerCall(owner, () =>
    owner.getByTestId("task-row").filter({ hasText: "Owner's private call" }).getByTestId("task-done").click());
  await expect(owner.getByTestId("task-row").filter({ hasText: "Owner's private call" })).toHaveCount(0);
  const db = await runtime.database();
  await db.prepare("UPDATE tasks SET status = 'open' WHERE note = ?").bind("Owner's private call").run();

  await open(owner, "/sequences", "Sequences");
  await owner.getByTestId("new-sequence").click();
  await owner.getByTestId("sequence-name").fill("Owner outreach");
  await owner.getByTestId("sequence-save").click();
  await expect(owner.getByRole("heading", { level: 1, name: "Owner outreach" })).toBeVisible();
  const sequenceUrl = new URL(owner.url()).pathname;
  const pauseSequence = await captureServerCall(owner, () => owner.getByTestId("sequence-status-toggle").click());
  await expect(owner.getByTestId("sequence-status")).toHaveText(/paused/i);
  await owner.getByTestId("sequence-status-toggle").click();
  await expect(owner.getByTestId("sequence-status")).toHaveText(/active/i);

  // The member reads shared records but cannot change the owner's.
  await open(member, "/contacts", "Contacts");
  await expect(contactRow(member, "tomas.varga@keelwater.com")).toBeVisible();
  await expect(contactRow(member, "tomas.varga@keelwater.com").getByTestId("contact-edit")).toHaveCount(0);
  await expect(contactRow(member, "tomas.varga@keelwater.com").getByTestId("contact-delete")).toHaveCount(0);
  const contactReplay = await replay(member, editContact);
  expectRefused(contactReplay, /owner or an admin/);
  const title = await db.prepare("SELECT title FROM contacts WHERE email = ?").bind("tomas.varga@keelwater.com").first("title");
  expect(title).toBe("COO and co-founder");

  await open(member, "/lists", "Lists");
  const ownerList = member.getByTestId("list-row").filter({ hasText: "Owner's final shortlist" });
  await expect(ownerList).toBeVisible();
  await expect(ownerList.getByTestId("list-rename")).toHaveCount(0);
  await expect(ownerList.getByTestId("list-delete")).toHaveCount(0);
  expectRefused(await replay(member, renameList), /owner or an admin/);
  expect(await db.prepare("SELECT name FROM lists").first("name")).toBe("Owner's final shortlist");

  // Tasks are private to their assignee; admins may view everyone's.
  await open(member, "/tasks", "Tasks");
  await member.getByTestId("tasks-filter-all").click();
  await expect(member.getByTestId("task-row")).toHaveCount(0);
  await expect(member.getByTestId("tasks-scope")).toHaveCount(0);
  await member.goto("/tasks?scope=everyone");
  await expect(member.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  await expect(member.getByText("Owner's second task")).toHaveCount(0);
  expectRefused(await replay(member, completeTask), /assigned to/);
  expect(await db.prepare("SELECT status FROM tasks WHERE note = ?").bind("Owner's private call").first("status")).toBe("open");

  // Only the sequence's owner or an admin may pause it.
  await member.goto(sequenceUrl);
  await expect(member.getByRole("heading", { level: 1, name: "Owner outreach" })).toBeVisible();
  await expect(member.getByTestId("sequence-status-toggle")).toHaveCount(0);
  await expect(member.getByTestId("add-step")).toHaveCount(0);
  expectRefused(await replay(member, pauseSequence), /owner or an admin/);
  expect(await db.prepare("SELECT status FROM sequences").first("status")).toBe("active");

  // The admin may change a member's contact, the member their own.
  await createContact(member, { firstName: "Lena", lastName: "Hart", email: "lena.hart@ridgeway.dev", title: "CTO" });
  await expect(contactRow(member, "lena.hart@ridgeway.dev").getByTestId("contact-edit")).toBeVisible();
  await open(owner, "/contacts", "Contacts");
  await contactRow(owner, "lena.hart@ridgeway.dev").getByTestId("contact-edit").click();
  await owner.getByTestId("contact-title").fill("CTO and co-founder");
  await owner.getByTestId("contact-save").click();
  await expect(contactRow(owner, "lena.hart@ridgeway.dev")).toContainText("CTO and co-founder");
  await open(owner, "/tasks", "Tasks");
  await expect(owner.getByTestId("tasks-scope")).toBeVisible();

  // Public routes show only what they must.
  expect((await runtime.fetch("/book/no-such-page/slots")).status).toBe(404);
  expect((await runtime.fetch("/u/not-a-real-token/confirm", { method: "POST", headers: { origin: `https://${runtime.hostname}` } })).status).toBe(404);
  await enableBooking(owner, { slug: "owner-intro", displayName: "Sam Keller", title: "Discovery call", duration: 15, timezone: "Europe/Berlin", noticeHours: 2 });
  const slots = await runtime.fetch("/book/owner-intro/slots");
  expect(slots.status).toBe(200);
  const body = await slots.json();
  expect(Object.keys(body).sort()).toEqual(["displayName", "duration", "slots", "timezone", "title"]);
  expect(JSON.stringify(body)).not.toContain("@");
  const publicPage = await runtime.fetch("/book/owner-intro");
  expect(publicPage.status).toBe(200);
  // A visitor cannot cancel or list meetings: those stay private.
  const visitor = await (await runtime.context(null)).newPage();
  const meetings = await visitor.goto("/meetings");
  expect(meetings.status()).not.toBe(200);
  // Turning the page off takes it down.
  await open(owner, "/meetings", "Meetings");
  await owner.getByTestId("booking-enabled").uncheck();
  await owner.getByTestId("booking-save").click();
  await expect.poll(async () => (await runtime.fetch("/book/owner-intro/slots")).status).toBe(404);
  console.log("authorization: ok");
} finally {
  await runtime.close();
}
