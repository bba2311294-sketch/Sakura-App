# Sakura Design Agency — Deployment & Environment Guide

## 1. Current Preview Architecture (Zero External Cost)
This running app includes a full-stack Express + React backend with:
- Persistent server-side atomic storage (`data/sakura-store.json`, excluded from Git).
- Encrypted owner authentication (`scrypt` + random salt + in-memory Bearer session tokens).
- Authoritative server-side PKR financial calculations (`Asia/Karachi` timezone).
- CSV exports (with formula-injection protection) and one-click JSON backups.

> **Before sharing or deploying**: either complete the one-time **First-Run Owner Setup** form immediately on first load, or set `OWNER_EMAIL` and `OWNER_PASSWORD` in your host's environment variables / secrets panel.

## 2. Environment Variables
| Variable | Required | Purpose |
| --- | --- | --- |
| `OWNER_EMAIL` | Optional | Authorised owner email. Overrides first-run setup when `OWNER_PASSWORD` is set. |
| `OWNER_PASSWORD` | Optional | Authorised owner password stored strictly on the server. |
| `APP_TIMEZONE` | Optional | Defaults to `Asia/Karachi`. |
| `VITE_SUPABASE_URL` | For Supabase | Project URL from Supabase Settings → API. |
| `VITE_SUPABASE_ANON_KEY` | For Supabase | Public anon key protected by Row Level Security. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only | Never expose with a `VITE_` prefix; use only in Netlify Functions / server routes. |

## 3. Deploying to Netlify + Supabase PostgreSQL Free
1. Create a free project at **Supabase** and run `/supabase/schema.sql` in the SQL Editor.
2. In **Supabase → Authentication → Users**, create your single owner email/password account and disable public sign-ups under **Authentication → Providers → Email**.
3. Insert your owner user UUID into `public.owner_accounts` using the commented statement at the bottom of `supabase/schema.sql`.
4. Connect this repository to **Netlify** (Free tier):
   - Build command: `npm run build`
   - Publish directory: `dist`
5. Add environment variables in **Netlify → Site settings → Environment variables**.

## 4. Practical Free-Tier Backup Strategy
- Click **Download Backup** (sidebar or Reports page) weekly or monthly to save a complete JSON snapshot (`services`, `sales`, and `saleItems`) to your device or Google Drive.
- Export **Sales History CSV** and **Reports CSV** at the end of every month for bookkeeping and tax records in Karachi.
- Keep `data/` and `.env*` files out of public Git repositories.
