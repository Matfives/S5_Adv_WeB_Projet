# Matking API

Express 5 serves JSON under `/api`. Each resource in `lists/` has routes, a controller and a mysql2 repository, except authentication, which uses Passport and the user repository. See the [Windows setup](../README.md#windows-setup) to prepare MySQL and install both applications.

## Run locally

From `webapp_serverside` in PowerShell, use `npm.cmd ci` for initial installation. Copy `.env.example` to `.env` only if missing. The application loads this file relative to `server.js`. Use an account with SELECT, INSERT, UPDATE and DELETE on Restaurant. Use a separate maintenance account for schema changes.

| Variable | Local setting |
| --- | --- |
| `DB_HOST`, `DB_PORT` | `127.0.0.1` and `3306` |
| `DB_NAME` | `Restaurant` |
| `DB_USER`, `DB_PASSWORD` | Your own MySQL credentials |
| `PORT` | `9000`. If changed, update the client's `VUE_APP_API_URL` |
| `NODE_ENV` | `development` for local HTTP |
| `SESSION_SECRET` | Optional in development. Production requires a private random value of at least 32 bytes |

Generate a secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Store it privately. Production cookies require HTTPS. The default process-local store is for development. Configure deployment-specific TLS, proxy trust, CORS and a shared session store before hosting.

For a new database run `node scripts/restaurant-account.js administrator` once. The optional numeric ID activates an existing unused admin record only. `node scripts/restaurant-account.js customer 1` activates an unused Client or customer with ID 1 if authorized. Use a private interactive terminal, enter hidden values, then type YES. The script refuses remote hosts and existing credentials. Public registration is another option for a new customer.

Start with `npm.cmd start`. Browser requests include credentials. CORS allows `http://localhost:8080` and `http://localhost:8081`. The signed, HTTP-only, SameSite=Lax session cookie lasts up to 24 hours. Passport rechecks the account, role and password fingerprint on restoration. API responses omit hashes and fingerprints.

## Endpoint guide

Paths below are relative to `/api`. Resource CRUD uses GET for lists and individual records, POST to create, PUT to replace editable fields and DELETE to remove by key.

| Resource | Access and keys |
| --- | --- |
| `GET /health` | Public process status. Database connections open on demand |
| `POST /auth/register` | Public. Accepts `user_name`, `email`, `password` and optional profile fields. Always creates a customer and signs them in. Attempts to select an administrator role receive 403 |
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Email/password sign-in, session destruction and current identity or visitor |
| `/restaurants`, `/dishes` | Public GET. Administrators write. Individual key `/:id` |
| `/users` | Administrator CRUD by `/:id`. Use `user_email` and optional write-only `password` on edit. New login accounts require both. Delivery staff use neither |
| `/orders` | Customers see their own lines. Administrators read and manage all lines. Key `/:orderId/:userId/:dishId` |
| `POST /orders/checkout` | Customer only. Session determines ownership. The database supplies prices |
| `GET /serve/me` | The signed-in customer's team |
| `/serve`, `GET /serve/options` | Administrator assignment CRUD by `/:staffId/:customerId` and eligible choices |
| `GET /statistics/dashboard` | Administrator only. Optional inclusive `startDate` and `endDate` in YYYY-MM-DD format |

An example simulated checkout body follows. Generate a new UUID v4 per draft and retain it across retries.

```json
{
  "checkoutId": "c0cad325-dfae-4933-b67c-6ba70014164d",
  "order_table": 3,
  "order_AdressBill": "Example address",
  "items": [{"dish_id": 1, "quantity": 2}, {"dish_id": 2, "quantity": 1}]
}
```

The API validates positive integers, up to 20 units per dish after merging duplicates, and a trimmed address of 1–50 characters. A conflicting `user_id` gets 403. The transaction locks the customer with `FOR UPDATE` and reads dishes `FOR SHARE`. One insert writes all lines or none. `CMD-` plus the UUID fits the existing key. This avoids races from choosing the next number by reading old orders.

A new order returns 201. An identical retry for that customer returns 200 with `replayed: true` and the stored amount. Different items, quantities, table or address under the same key return 409. An omitted key generates a new UUID on each call. If lines are edited or deleted by an administrator, the receipt can change or disappear. The client should check history before recreating a lost draft. No money changes hands.

Invalid inputs normally return 400, unauthenticated access 401, forbidden roles or owners 403, missing resources 404 and conflicts 409. Duplicate emails, protected references and last-administrator changes have specific messages. The [SQL guide](../docs/STATISTICS.md) explains why the full amount repeats on each line and how it is counted once.

## Tests

Run these individually from this folder on a local development instance. Avoid other database writers during checksum comparisons.

| PowerShell command | Scope |
| --- | --- |
| `npm.cmd test` | Node unit tests with doubles. No database required |
| `npm.cmd run test:statistics:mysql` | Real HTTP, bcrypt, Passport and MySQL. A pinned connection and JSON_TABLE adapter expose temporary fixture rows to the real statistics queries. Requires SELECT and CREATE TEMPORARY TABLES |
| `npm.cmd run test:final:mysql` | Real API, sessions, provisioning and CRUD on a unique loopback `matking_test_…` schema. Requires permission to create, use and drop that disposable database. Uses the fresh file's table definitions and inserts. Cleanup runs in finally |
| `npm.cmd run test:serve:mysql` | Persistent local Restaurant. Requires an administrator and two unused pairs with different staff and customers. Only the initial credential lookup is stubbed. Temporary assignments are replaced and removed. Compares pairs, orphan counts and all five checksums |
| `node scripts/restaurant-account.js verify` | Optional private live-account check. Requires an active customer and administrator. Checks real logins, cookies, dates, counts and spending without creating orders |

The automated tests use HTTP clients. The [browser demonstration](../docs/DEMO.md) is a separate check. An interrupted process can prevent cleanup. Inspect only the specific test objects before taking any recovery action.
