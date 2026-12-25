# Project memory

## Product intent & audience

- Vite + React app; styling via Tailwind with a shared theme/token file.
- Data-heavy dashboard/admin product: tables and cards are core components (dashboard cards, recent transactions, sales history, reports, services/bookings list, filters, stats).
- Date-range filtering on data views (All Time, Today, This Week, This Month, This Year) backed by an API helper.

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Headings use Poppins via `font-display` utility; typography centralized in a shared theme file — prefer global token changes over per-component class edits.
- Table detail text standardized to 16px across all table views (Dashboard, Sales History, Reports, Services), including IDs, service names, dates, quantities, prices, totals, statuses, action links, and compact mobile sales details.
- User has repeatedly found small table text unacceptable: bumps at 12→13px, 12→14px, then 14→16px after saying "still small looking." Lesson: incremental changes (1–2px) are too subtle; make step changes large enough to be clearly visible, and verify visually via screenshot rather than assuming the class change landed.
- Scope such size changes to table body cells and compact equivalents; don't change form controls, headings, or filters.
- Treat tables and cards as shared reusable components so scale changes propagate; a few repeated class patterns remain and could use a focused cleanup.

## Decisions, constraints & rationale

- Build root points at `Sakura-App-main`; the top-level `src` folder is missing several files (full copies exist in `Sakura-App-main`), so changes are made there.
- App builds cleanly and passes TypeScript type checking via a `type-check` script using the existing TS config.
- Fixed pre-existing API helper type issues while adding checks: date filter preset names match visible filter labels (Week/Month/Year), and auth status response returns all required fields.

## Open questions & assumptions

- User may still want larger text after reviewing the 16px change; possible that typography scale or base font size needs adjusting globally rather than per-view if dissatisfaction continues.
- No `.bolt/prompt` exists yet; global instructions may be added there later.