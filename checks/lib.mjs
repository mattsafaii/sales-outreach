// Shared steps for the release checks. Each suite is a plain node script.
import { expect } from "/home/user/oss-new/control/runtime/index.mjs";

export { expect };

/** Opens a page in the member area and waits for its heading. */
export async function open(page, path, heading) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
}

export async function createCompany(page, company) {
  await open(page, "/companies", "Companies");
  await page.getByTestId("new-company").click();
  await page.getByTestId("company-name").fill(company.name);
  await page.getByTestId("company-domain").fill(company.domain ?? "");
  await page.getByTestId("company-industry").fill(company.industry ?? "");
  await page.getByTestId("company-employees").fill(String(company.employees ?? ""));
  await page.getByTestId("company-location").fill(company.location ?? "");
  await page.getByTestId("company-save").click();
  await expect(page.getByTestId("company-row").filter({ hasText: company.name })).toBeVisible();
}

/** Fills the contact dialog that is open; leaves it to the caller to save. */
export async function fillContact(page, contact) {
  await page.getByTestId("contact-first-name").fill(contact.firstName);
  await page.getByTestId("contact-last-name").fill(contact.lastName ?? "");
  await page.getByTestId("contact-email").fill(contact.email);
  await page.getByTestId("contact-title").fill(contact.title ?? "");
  await page.getByTestId("contact-phone").fill(contact.phone ?? "");
  await page.getByTestId("contact-location").fill(contact.location ?? "");
  if (contact.company) await page.getByTestId("contact-company").selectOption({ label: contact.company });
  if (contact.stage) await page.getByTestId("contact-stage").selectOption(contact.stage);
}

export async function createContact(page, contact) {
  await open(page, "/contacts", "Contacts");
  await page.getByTestId("new-contact").click();
  await fillContact(page, contact);
  await page.getByTestId("contact-save").click();
  await expect(page.getByTestId("contact-row").filter({ hasText: contact.email })).toBeVisible();
}

export function contactRow(page, email) {
  return page.getByTestId("contact-row").filter({ hasText: email });
}

export async function createList(page, name) {
  await open(page, "/lists", "Lists");
  await page.getByTestId("new-list").click();
  await page.getByTestId("list-name").fill(name);
  await page.getByTestId("list-save").click();
  await expect(page.getByTestId("list-row").filter({ hasText: name })).toBeVisible();
}

export async function addTask(page, email, task) {
  await open(page, "/contacts", "Contacts");
  await contactRow(page, email).getByTestId("contact-add-task").click();
  await page.getByTestId("task-type").selectOption(task.type);
  await page.getByTestId("task-due").fill(task.due);
  await page.getByTestId("task-priority").selectOption(task.priority ?? "medium");
  await page.getByTestId("task-note").fill(task.note ?? "");
  await page.getByTestId("task-save").click();
  await expect(page.getByTestId("task-save")).toBeHidden();
}

export async function enableBooking(page, booking) {
  await open(page, "/meetings", "Meetings");
  await page.getByTestId("booking-enabled").check();
  await page.getByTestId("booking-slug").fill(booking.slug);
  await page.getByTestId("booking-name").fill(booking.displayName);
  await page.getByTestId("booking-title").fill(booking.title);
  await page.getByTestId("booking-duration").selectOption(String(booking.duration));
  await page.getByTestId("booking-timezone").fill(booking.timezone ?? "UTC");
  await page.getByTestId("booking-notice").fill(String(booking.noticeHours ?? 1));
  await Promise.all([
    page.waitForResponse((r) => r.url().includes("/_serverFn/") && r.request().method() === "POST"),
    page.getByTestId("booking-save").click(),
  ]);
  await expect(page.getByTestId("booking-link")).toContainText(`/book/${booking.slug}`);
}

/** Waits for the next server-function POST that the action triggers and returns it. */
export async function captureServerCall(page, action) {
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/_serverFn/") && r.method() === "POST"),
    action(),
  ]);
  const response = await request.response();
  expect(response?.ok()).toBe(true);
  const headers = {};
  for (const [name, value] of Object.entries(request.headers())) {
    if (/^(content-type|accept|x-tsr)/i.test(name)) headers[name] = value;
  }
  return { url: request.url(), body: request.postData(), headers };
}

/** Sends a captured server-function call again from another person's page. */
export function replay(page, call) {
  return page.evaluate(async ({ url, body, headers }) => {
    const response = await fetch(url, { method: "POST", headers, body });
    return { status: response.status, text: await response.text() };
  }, call);
}

/** A weekday date (YYYY-MM-DD) `days` from today in UTC. */
export function isoDay(days) {
  return new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
}
