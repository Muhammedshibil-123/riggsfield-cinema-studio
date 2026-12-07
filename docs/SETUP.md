# Riggsfield Cinema Studio setup

## 1. Install
```
npm install
```

## 2. Supabase (database + login)
1. Create a free Supabase project named `riggsfield-cinema-studio`.
2. Enable the Data API and automatic RLS. Leave automatic API access to new tables off. In SQL Editor, run the files in `supabase/migrations` in numerical order: `0001_init.sql`, `0002_folder_ownership.sql`, and `0003_data_api_grants.sql`. Run each migration once.
3. Project Settings → API: copy the **Project URL**, the **anon/publishable key** and the **service_role key**.
4. Put the URL and anon key in `wrangler.jsonc` → `vars` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`). Both are public.
5. Authentication → Providers → **Google**: turn it on and paste a Google OAuth client ID and secret.
   Make them in Google Cloud Console → Credentials → OAuth client (Web). Add Supabase's callback URL
   (shown on the Supabase Google provider page) as an authorized redirect URI.
6. Authentication → URL Configuration: set **Site URL** to your site address and add
   `http://localhost:5173` to the redirect URLs for local testing. Email sign-in links work by default.

## 3. Secrets (never in git)
Local: copy `.dev.vars.example` to `.dev.vars` and fill in:
- `SUPABASE_SERVICE_ROLE_KEY`: from step 2.3.
- `KEYS_ENCRYPTION_SECRET`: a random string of 32+ characters. It encrypts everyone's API keys.
  If you lose or change it, every saved key must be entered again.

Production:
```
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put KEYS_ENCRYPTION_SECRET
```

## 4. Run and deploy
```
npm run dev      # local site + API
npm test         # unit tests
npm run deploy   # builds and publishes to <name>.workers.dev
```

## 5. MCP access
Create a token in Settings under MCP connector. Use the site's HTTPS /mcp endpoint
and send Authorization: Bearer <token> from a client supporting custom headers.
URL-only connectors need an OAuth integration. Revoke previously shared tokens.
Tokens allow spending provider credits and changing account data.

## 6. Hosting limits
Keep both accounts on free plans and avoid paid add-ons. Quotas, inactivity pauses
and provider charges still apply. The optional daily health check uses SITE_URL
and does not guarantee uptime. Download results before provider links expire.

## What is stored where
- Supabase: folders, generation history (prompt, settings, result links), settings, favourites,
  encrypted API keys, hashed connector tokens. No media files.
- Your browser only: uploaded reference files and Google results (`/local-media/...`). Another
  device, or a cleared browser, will not have them: upload again.
- Higgsfield/Vivix: results stay on their storage; the history keeps the links.
