# SplitTrip architecture

SplitTrip is a multi-trip application. The selected trip is loaded from the authenticated account's memberships and passed through the UI, API, persistence, and revision boundaries. Traveler colors are shared through `lib/person-color.ts`.

## Client boundaries

The web release renders React Native primitives through React Native Web inside the existing Vinext routes. Expo starts at `client/index.ts`. Shared account, trip and expense controls live in `client/`; web links use client routing with ordinary anchors for direct visits and new tabs. The browser also owns the pointer-driven spending wheel, file inputs, the date picker, and recovery drafts. Native requests in `client/api.ts` use the configured server origin and its session cookie.

- `app/page.tsx` loads the selected membership-backed trip and composes its workspace. `app/trips/page.tsx` owns trip selection and creation.
- `features/trip/use-trip-sync.ts` owns loading, the local recovery draft, revision tracking, queued writes, polling, three-way merges, and conflict resolution. Storage keys are trip-scoped.
- `features/settlements/settlement-panel.tsx` owns settlement recording and payment-history presentation.
- `features/people/person-breakdown.tsx` owns a member's itemized spending view.
- `features/overview/spending-chart.tsx` owns the interactive spending wheel and its protected activity-log unlock gesture.
- `features/receipts/receipt-editor.tsx` binds the shared editor in `client/receipt-editor.tsx` to the browser date picker. The shared editor owns receipt details, item allocation controls, category corrections, and receipt validation presentation.
- `features/trip/trip-sidebar.tsx` owns the receipt list, image import entries, and their processing states.
- `client/ui.tsx` and `client/number-field.tsx` provide shared light/dark controls, including editable decimal drafts. Platform-specific pickers can be passed into shared views.
- Pure receipt calculations and normalization live in `lib/receipt-domain.ts`; formatting lives in `lib/format.ts`.

The intended request path is:

`feature UI -> trip sync/controller or API action -> API route -> database facade -> focused repository`

## Server boundaries

- `lib/database.ts` is the compatibility facade and receipt transaction repository. Existing API routes can keep importing it while implementations move behind focused modules.
- `lib/server/database-schema.ts` is the only executable schema definition.
- `lib/server/trip-repository.ts` owns trip creation, membership lookup, available-account selection, and access checks. `trip-request.ts` applies those checks to API requests.
- `lib/server/activity-repository.ts`, `shopping-repository.ts`, and `scan-usage-repository.ts` own their tables and mappings.
- `lib/server/database-snapshot-service.ts` owns snapshot scheduling, retention, validation, and restore orchestration through an injected database runtime.

A fresh database starts at schema version 2. Version 1 databases and restored snapshots upgrade in place, assigning EUR to existing trips and preserving all stored amounts.

## Multi-trip boundary

Every trip-owned query must carry an authorized trip ID. The database model uses:

- `trips` and `trip_members` for identity and authorization;
- `trip_revisions` for independent optimistic-concurrency streams;
- non-null `trip_id` columns on receipts, pending images, shopping items, settlement payments, and activity logs;
- trip-specific client recovery keys and API query parameters.

Accounts may be deactivated, but their rows and historical attribution remain intact. Only active accounts can be selected for new trips.

## Guardrails

- Domain rules should be pure functions with unit coverage.
- API mutations remain server-authoritative for account attribution and revision changes.
- API routes must call the shared trip request/access boundary before reading or mutating trip-owned records.
- Right-click and long-press interactions may be shortcuts, never the only path to an action.
- Do not reintroduce autosave refs, storage keys, or schema DDL in `app/page.tsx` or `lib/database.ts`; the architecture test enforces these seams.
