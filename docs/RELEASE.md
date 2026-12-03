# Testing a release

Use Node.js 24 and run `npm ci`, `npm run lint`, `npm test` and `npm audit`. Test the production Docker image and the opt-in demo on separate, disposable volumes.

| Flow | Acceptance check |
| --- | --- |
| First boot | Create the administrator using the volume setup code. Confirm the trip library is empty and the account persists after restart. |
| Invitations | Register a second traveler. Check that an expired or exhausted invitation gives a useful message. |
| Membership | Check that each account can only open its own trips. |
| Receipts | Enter a manual receipt, attach a photo, split items and resolve conflicting edits from two browsers. |
| Optional AI | With a configured provider, scan a receipt on a phone and check its totals. With AI disabled, verify manual entry and photo attachments. |
| Settlement | Record a payment and confirm it from the other account. |
| Recovery | Reset a traveler password. Restore a snapshot in a disposable instance and confirm receipt photos, totals and payment history. |
| Demo | Sign in as both the demo administrator and a traveler using the credentials in the README. |

Before tagging, check that the source archive contains only distributable files and review the production image contents. Keep real databases, snapshots, receipt photos, environment files and credentials outside both artifacts.
