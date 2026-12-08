# Sales Outreach

A shared prospect book for your team: keep contacts and companies, group them into lists, run multi-step email and task sequences, work a daily task queue, and let people book meetings with you from a public page.

Inspired by https://apollo.io

Built with [oss.new](https://oss.new) for [EveryApp](https://github.com/every-app/every-app).

## Features

- Keep shared contacts and companies, then search, filter, sort and page through them.
- Save contacts into named lists, one at a time or in bulk from a filtered table.
- Build sequences of email, call, social and general steps with waits and merge fields, and enroll contacts or whole lists.
- Work a daily queue of tasks from sequences and your own, and send manual emails from prefilled drafts.
- Share a booking page where people outside the team pick a free time with you.

Left out: accounts and sign-in, which your Gateway handles; a bought contact database and enrichment; AI writing; a dialer; CRM sync and integrations; connecting your own mailbox and deliverability tools; forms, routing and dashboards; deals; billing; A/B tests and CSV import or export.

## Setup

```sh
pnpm install
pnpm dev          # run locally
pnpm test         # unit tests
pnpm run deploy   # deploy behind your Gateway
```

Or install the release with `pnpm everyapp install <repository url>`.

There are no secrets or settings to fill in. Email is optional: once the Gateway has a sender (`everyapp secret set EMAIL_FROM EMAIL_FROM_NAME` on the Gateway), sequence emails, task emails and meeting confirmations go out. To stop sequences when a contact replies by email, route an address to the app with `everyapp email set --inbound <address>`; replies can always be marked by hand.

The checks in `checks/` run against the packaged release with a stand-in email service; real delivery and a live deployment aren't covered by them.

## Limitations

- Until the Gateway has an email sender, automatic email steps are logged as not sent and retried every hour.
- Mail goes out from the Gateway's sender with replies directed to the sequence owner; it is not sent from your own mailbox.
- The cron takes up to 50 due steps a minute.
- Booking pages show the next two weeks; a time zone is entered as an IANA name such as `Europe/Berlin`.
- Replies are detected by inbound email only when an address is routed; anyone can send from a spoofed address, which at most ends a run early.
