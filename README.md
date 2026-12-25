# SMC Inventory

A responsive Special Mahableshwar Chana website and Supabase-backed multi-store inventory application. The home page features Salted Chana, Peri-Peri Chana, Salted Peanuts, and Peri-Peri Peanuts. The Inventory Portal uses Supabase email/password authentication, loads the signed-in profile and RLS-scoped inventory, and executes inventory changes only through PostgreSQL RPC functions.

## Run locally

Requires Node.js 20+ and npm.

1. Install dependencies with `npm install`.
2. Start the development server with `npm run dev`.
3. Run calculation tests with `npm test`.
4. Create a production build with `npm run build`.

## Supabase database

The PostgreSQL migration is in `supabase/migrations/202612220001_inventory.sql`. It creates the profile/store/product model, inventory balances, immutable transaction ledger, row-level policies, and security-definer RPCs for godown-to-store transfers, store-to-store transfers, and stock-out. All balance writes in those workflows happen in the database transaction; browser clients are denied direct balance/ledger writes. Admins alone can call transfer functions; store users' stock-out location is derived from their database profile.

To connect a Supabase project:

1. Apply the migration using the Supabase CLI or SQL editor.
2. Create users in Supabase Auth, then create each user's `profiles` row. Admin profiles use `role = 'admin'` and no `store_id`; store profiles use `role = 'store'` and an assigned active `store_id`.
3. Add active stores and products, plus opening balance rows in `godown_inventory` and `store_inventory` as appropriate.
4. Put the Supabase Project URL and publishable/anon key in the root `.env` as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Never use the service-role key in the browser app.
5. In Supabase **Authentication → URL Configuration**, set the local Site URL to `http://localhost:5173` and add `http://localhost:5173/**` plus `http://127.0.0.1:5173/**` as allowed redirect URLs for local development.
6. Restart the Vite server after editing `.env`, open the landing page, and select **Inventory portal** to sign in. Use **Forgot your password?** to request a reset email; its redirect is set to the current app origin and a valid recovery session shows the new-password form.

If the hosted project was migrated before the inventory read-grant fix, run `supabase/migrations/202612250001_fix_inventory_select_grants.sql` once in the Supabase SQL Editor. Authenticated `SELECT` grants do not bypass the row-level security policies.

The signed-in role is read from the protected profile row; it cannot be switched in the UI. Admin and store views read only data permitted by database RLS. Admins can add stores from **Stores → New store** and products from **Stock → New product**; RLS restricts those catalog writes to admins. New products start with no balance until an admin records godown stock and transfers it as needed. Stock-out, stock receipt, godown-to-store, and store-to-store movements call validated RPCs; the browser does not write balances or ledger rows directly.

## Landing page images and map

The landing-page header and footer use the uploaded `public/images/logo.png`. Put the snack photographs in `public/images/` using the filenames documented in `public/images/README.md`; the page uses its built-in artwork as a fallback until those images are present. The map section currently points to Mahabaleshwar town in Google/Apple Maps; update the search destination to your exact public shop or office address when you want a precise pin. Map links open the installed maps app where the device supports it, otherwise they open the web map.

## Inventory invariants

- Quantities are kilograms with three decimal places; all movements require a positive quantity.
- Godown and store balances cannot be negative.
- Store transfers debit and credit the same amount atomically and preserve combined store stock.
- Stock-out is bounded by the assigned store balance and is recorded in the ledger.
- Transfers capture actor, locations, product, quantity, event time, reference, notes, and transaction ID.
- A request UUID is unique in the transaction ledger to reject duplicate submissions.

The pure calculation tests cover the requested 100 kg initial godown, 30 kg and 20 kg godown transfers, 5 kg store transfer, and 3 kg stock-out scenario. `supabase/tests/security_contract.sql` checks browser grants and transaction types; `supabase/tests/inventory_rpc.sql` runs the end-to-end RPC scenario and verifies store-user authorization and inventory isolation in a local Supabase test database. Run those SQL scripts after migrations using a privileged test connection before production deployment.
# SMC
