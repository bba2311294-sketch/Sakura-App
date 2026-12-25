# Project memory

## Product intent & audience

- Vite + React app; styling via Tailwind with a shared theme/token file.
- Data-heavy dashboard/admin product: tables and cards are core components (dashboard cards, recent transactions, sales history, reports, services/bookings list, filters, stats).
- Includes date-range filtering on data views (All Time, Today, This Week, This Month, This Year) backed by an API helper.

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Headings use Poppins via `font-display` utility; typography centralized in a shared theme file — prefer global token changes over per-component class edits.
- Table detail text standardized to 12px across all table views (Dashboard, Sales History, Reports, Services), including IDs, service names, dates, quantities, prices, totals, statuses, action links, and compact mobile sales details.
- Scope such size changes to table body cells and compact equivalents; don't shrink form controls or general page text.
- Treat tables and cards as shared reusable components so scale changes propagate; a few repeated class patterns remain and could use a focused cleanup.

## Decisions, constraints & rationale

- Build root points at `Sakura-App-main`; the top-level `src` folder is missing several files (full copies exist in `Sakura-App-main`), so changes are made there.
- App builds cleanly and now also passes TypeScript type checking; a `type-check` script was added using the existing TS config.
- Fixed pre-existing API helper type issues while adding checks: date filter preset names now match the visible filter labels (Week/Month/Year), and auth status response returns all required fields.

## Open questions & assumptions

- User may want further nudging of text sizes up or down after review (they requested 12px for table details; earlier small text was bumped 12→13px, 14→15px — scope may differ per view).
- No `.bolt/prompt` exists yet; global instructions may be added there later.