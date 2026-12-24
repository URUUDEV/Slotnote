# Slotnote

A lightweight appointment system for independent studios. Each studio has a public booking page at `/book/<slug>` and an owner diary at `/owner/<slug>`.

## Pilot workspaces

| Studio | Slug | Owner enrollment |
| --- | --- | --- |
| Rey’s Beauty House | reys-beauty-house | Private invitation and Twilio Verify over WhatsApp |
| Copperline Barber Studio (fictional) | copperline-studio | Private invitation, sign-in number and password |

Copperline uses sample contacts and sends no external messages. Its public booking page starts accepting test requests when its owner completes setup. Each vendor has independent services, prices, opening hours, deposits, bookings, sessions and rate limits. The pilot uses one appointment calendar per vendor.

## Runtime

Run `npm ci` and use `vercel dev` with a linked project and a private Vercel Blob store. No compile step is required. Vercel serves the files in `public/` and executes the HTTP handlers in `api/`. Local development and preview environments should use a separate store from production.

The server needs `BLOB_READ_WRITE_TOKEN`. Owner invitation URLs carry a random secret in the fragment `#setup=<secret>`. Set the SHA-256 hex digest of that secret in `OWNER_INVITE_HASH` for Rey’s or `INVITE_COPPERLINE_STUDIO` for Copperline. Give the raw link privately to the intended owner. A successful enrollment binds that workspace to the first verified owner (or the test owner’s password for Copperline).

Rey’s uses `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID`, `TWILIO_WHATSAPP_FROM`, and `TWILIO_BOOKING_CONTENT_SID`. Its WhatsApp-approved booking template takes reference, status, date, time and services in that order. Customer notifications require opt-in. `CRON_SECRET` protects the scheduled message-queue retry endpoint. The original root booking URL and owner invitation continue to resolve to Rey’s workspace.

## Self-service studio registration

Share `/signup`. An owner chooses a unique public slug, daily hours (Zambia time), services, prices, durations and a deposit. Publishing creates a private studio record and owner account in one conditional write. The owner receives their booking link and private dashboard link. Existing pilot slugs remain reserved.

Self-service studios sign in with a phone number and password. Registration checks a WhatsApp code when Twilio Verify is configured; otherwise the number is stored as unverified. Appointment updates appear in the customer receipt and owner diary. Automatic messaging and payment collection are separate from this release.

### Paste a service list during signup

The owner can paste a price list and review the proposed names, prices and durations before the draft is added to their menu. Missing fields stay blank. Publish continues to use the existing server-side signup validation.

To enable AI extraction, import `automation/n8n-menu-import.json` into n8n and attach two **Header Auth** credentials:

1. On **Slotnote webhook**, use header name `X-Slotnote-Webhook-Token` and a private random token.
2. On **Extract services**, use header name `Authorization` and value `Bearer <OpenAI API key>`. Keep that key in n8n credentials.
3. Publish the workflow. In Vercel Production set `N8N_MENU_WEBHOOK_URL` to the Webhook node’s HTTPS **Production URL** and set the same private token in `N8N_MENU_WEBHOOK_TOKEN` as a Secret. Redeploy.

The workflow receives text and returns a JSON object with a `services` array of `name`, `price`, and `minutes`. Without webhook configuration, or when the webhook fails, the browser extracts explicitly listed details locally. Keep customer information out of pastes. Source text is not saved to the studio record.
