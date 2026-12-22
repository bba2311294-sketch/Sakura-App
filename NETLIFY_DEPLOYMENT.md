# Sakura Design Agency — Netlify + Supabase Free Deployment Guide

This app automatically runs in **two modes**:
- **Local / Node preview**: When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are not set, it connects to the bundled Express server (`server.ts`) and saves data locally in `data/sakura-store.json`.
- **Netlify + Supabase Free (live production)**: When `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are configured in Netlify, the app connects directly to **Supabase Auth + PostgreSQL** with Row Level Security (`RLS`) and server-side PostgreSQL RPC calculations.

## Step 1: Set up Supabase PostgreSQL Free
1. Create a free project at **https://supabase.com**.
2. Open **SQL Editor → New Query**, paste the full contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Authentication → Users → Add User**, create your single owner email and password, and **copy the User UUID**.
4. Under **Authentication → Sign In / Providers**, disable public sign-ups (**Allow new users to sign up → OFF**).
5. In **SQL Editor**, register your owner UUID (replace the values with yours):
   ```sql
   insert into public.owner_accounts (auth_user_id, email)
   values ('YOUR-USER-UUID-HERE', 'your-owner-email@example.com');
   ```
6. Open **Project Settings → API** and copy:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **anon public key** (safe for frontend use because RLS blocks all non-owners)

## Step 2: Configure Netlify & Redeploy
1. Push your updated code from AI Studio to **GitHub**.
2. In **Netlify → Site configuration → Environment variables**, add:
   - `VITE_SUPABASE_URL` = your Supabase **Project URL**
   - `VITE_SUPABASE_ANON_KEY` = your Supabase **anon public key**
   *(Never add `SUPABASE_SERVICE_ROLE_KEY` as a `VITE_` variable.)*
3. Go to **Netlify → Deploys → Trigger deploy → Clear cache and deploy site**.
4. Open your Netlify URL and sign in with the owner email & password you created in Supabase.

## Free-Tier Backup Strategy
- Click **Download Backup** inside the app (sidebar or Reports page) weekly or monthly to save a complete JSON backup (`services`, `sales`, and `saleItems`).
- Export **Sales History CSV** and **Reports CSV** monthly for bookkeeping in Karachi.
