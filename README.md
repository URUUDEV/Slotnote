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

## Onboard the next studio

Add its verified business details and service menu to `public/catalog.js`. Use a permanent URL slug and preserve existing service indexes. Configure its private invitation hash, confirm its message sender and template suit the business, then test enrollment, a booking request, confirmation and cancellation from separate devices before sharing the public link. Customer-facing pages only show the selected studio.
