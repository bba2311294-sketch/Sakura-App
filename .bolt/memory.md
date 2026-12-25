# Project memory

## Product intent & audience

- Vite + React app; styling via Tailwind with a shared theme/token file.
- Data-heavy dashboard/admin product: tables and cards are core components (dashboard cards, recent transactions, sales history, reports, bookings list, filters, stats).

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Headings use Poppins (applied via `font-display` utility); replaces the previous serif heading font.
- Table/card text bumped up for readability: 12px → 13px for small text (labels, filters, stats), 14px → 15px for regular body text.
- Typography is centralized in a shared theme file — prefer global token changes over editing per-component class names.
- Treat tables and cards as shared reusable components so scale changes propagate.

## Decisions, constraints & rationale

- Both typography changes applied (larger table/card text + Poppins headings), confirmed by user.
- Build root points at `Sakura-App-main`; the top-level `src` folder is missing several files (full copies exist in `Sakura-App-main`), so changes are made in `Sakura-App-main`.
- App builds cleanly after changes.

## Open questions & assumptions

- User may want further nudging of the text sizes up or down after review.
- No `.bolt/prompt` exists yet; global instructions may be added there later.