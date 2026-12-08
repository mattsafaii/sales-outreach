import { defineEveryApp } from "@every-app/sdk";

// defineEveryApp types the manifest. The Gateway keeps it; the Worker gets
// the bindings it lists (env.DB), never the file.
export default defineEveryApp({
  id: "sales-outreach",
  name: "Sales Outreach",
  description:
    "A shared prospect book with email and task sequences, a daily task queue and a public meeting booking page.",
  icon: "/icon.svg",
  resources: {
    d1: ["DB"],
  },
  capabilities: {
    // In the optional "email" feature below.
    email: {
      access: "write",
      why: "Sends sequence emails, emails written from tasks, and meeting confirmations and cancellations.",
    },
  },
  // Optional: without email, automatic email steps wait and show why, and
  // everything else works.
  features: {
    email: {
      name: "Sending email",
      why: "Sends sequence emails, emails written from tasks, and meeting confirmations and cancellations.",
      capabilities: ["email"],
    },
  },
  // When an address is routed here (everyapp email set --inbound), a
  // contact's reply ends their sequence (the email() export in src/entry.worker.ts).
  email: { inbound: true },
  // Every member works the shared prospect book.
  access: "everyone",
  // Only what people outside the organization must reach: a member's booking
  // page and the unsubscribe link in sequence emails, plus the built assets
  // those two pages load. Each route checks its own slug or token.
  public: [
    { path: "/book/:slug", methods: ["GET"] },
    { path: "/book/:slug/slots", methods: ["GET"] },
    { path: "/book/:slug/reserve", methods: ["POST"] },
    { path: "/u/:token", methods: ["GET"] },
    { path: "/u/:token/confirm", methods: ["POST"] },
  ],
  publicAssets: ["/assets/**", "/icon.svg"],
});
