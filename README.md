# Chez Matking Restaurant

A Vue 3 restaurant application for browsing menus, placing simulated orders and managing five related MySQL tables. Administrators can follow an order from its dish lines to seven live analytics sections.

[Demonstration guide](docs/DEMO.md) · [API and tests](webapp_serverside/README.md) · [SQL metrics](docs/STATISTICS.md) · [Service assignments](docs/SERVICE_MANAGEMENT.md)

## Project layout

| Path | Purpose |
| --- | --- |
| `webapp_clientside/src/` | Vue 3, Vue Router, components, views, CSS and Fetch services |
| `webapp_serverside/server.js` | Node.js, Express 5, CORS, express-session and Passport Local |
| `webapp_serverside/config/` | mysql2 pool, account validation, bcrypt and session restoration |
| `webapp_serverside/lists/` | Auth, restaurant, dish, user, order, serve and statistics endpoints |
| `webapp_serverside/scripts/` and `test/` | Local provisioning and Node test suites |
| `Restaurant_Poisson_Sieux.sql` | Fresh MySQL 8 installation with sample data |
| `migrations/001_upgrade_restaurant_schema.sql` | Guarded upgrade for the original legacy database |
| `docs/` | Migration procedure, analytics, services and oral demonstration |

## Windows setup

Tested with Node.js 24, npm, MySQL 8.0.45 and PowerShell. Use MySQL Workbench for SQL. The examples start in the checkout root. Open that folder in File Explorer, type `powershell` in the address bar and press Enter. Use `npm.cmd` to avoid PowerShell script policy issues.

### 1. Install the two applications

```powershell
Set-Location .\webapp_serverside
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
Set-Location ..\webapp_clientside
npm.cmd ci
Set-Location ..
```

Keep the backend `.env` private. Set `DB_HOST=127.0.0.1`, `DB_PORT=3306`, `DB_NAME=Restaurant` and your own `DB_USER` and `DB_PASSWORD`. Use `PORT=9000` and `NODE_ENV=development` locally. An empty `SESSION_SECRET` generates a private random secret on startup. See the [backend settings](webapp_serverside/README.md) for HTTPS deployments and test privileges.

The optional client variable `VUE_APP_API_URL` is the API origin, default `http://localhost:9000`. Omit `/api` and the trailing slash. Client variables are public. Use the same hostname for the browser and the API.

### 2. Choose one database path

In Workbench run `SHOW DATABASES LIKE 'Restaurant';` on the configured instance.

- **New installation only.** If the database is absent, open `Restaurant_Poisson_Sieux.sql` with **File → Open SQL Script**. Enable stop on errors and execute the whole file once. It creates the database and five InnoDB tables with ten rows each. The ten initial orders represent ten units and €222 in recorded value. Six Client records and four Livreur records have no login. Provision a separate administrator below.
- **Already upgraded.** Leave the data in place. Check `SHOW CREATE TABLE Restaurant.Users;` and `SHOW CREATE TABLE Restaurant.order_;` for the nullable authentication fields, quantity and three-column key described below. Keep existing accounts and assignments. Skip installation and migration.
- **Original legacy schema.** Stop all writers, verify a restorable structure and data backup and follow [migration 001](docs/MIGRATION_001.md). Review the legacy rows and definitions before authorizing `CALL matking_upgrade_001(TRUE, FALSE);` in a Workbench editor copy. The first flag acknowledges review. The second keeps dormant accounts valid. The script checks the original ten lines before assuming a quantity of one. If checks disagree, stop and investigate. DDL can commit separately.

Never run the fresh installation over an existing database, even after an error. The SQL file and migration serve different starting points. The JSON file is not an installation step.

### 3. Create local accounts

In a private PowerShell window at the checkout root, run this once if there is no administrator.

```powershell
Set-Location .\webapp_serverside
node scripts/restaurant-account.js administrator
```

Enter a display name, email, password and password confirmation. Type `YES` when prompted. Input is hidden, including the name and confirmation. Use a unique email of at most 100 characters and a password of at least 12 characters after trimming, at most 72 UTF-8 bytes. The script creates a separate administrator with no restaurant. It never grants delivery staff administrator rights.

A customer can use **Login → Register** after startup. To preserve an existing customer's order history, activate that person's unused Client or customer record with permission instead. For example, from the backend folder, if ID 1 is the intended account, run `node scripts/restaurant-account.js customer 1`. Existing credentials cannot be overwritten by this command. To verify both accounts privately, run `node scripts/restaurant-account.js verify` and enter the customer credentials first, then the administrator's. This opens a temporary HTTP listener and reads the configured database.

### 4. Start the application

Open two PowerShell windows at the checkout root. In the first run

```powershell
Set-Location .\webapp_serverside
npm.cmd start
```

In the second run

```powershell
Set-Location .\webapp_clientside
npm.cmd run serve -- --host localhost --port 8081
```

Open [Chez Matking](http://localhost:8081/). [API health](http://localhost:9000/api/health) checks Express. Opening **Our dishes** also checks MySQL. Use Ctrl+C in each window to stop. After a server restart, sign in again.

## Who can do what

| Role | Access |
| --- | --- |
| Visitor | Browse dishes and restaurants, register as a customer and sign in |
| Customer or Client | View own profile, orders and service team. Submit own simulated checkout |
| Administrator or admin | Manage all five tables, open the dashboard and provision login accounts |
| Livreur or Delivery driver | Assignment record only. No sign-in or administrative privileges |

Express checks every protected request. Missing sessions receive 401 and disallowed roles receive 403. The Vue router controls navigation. Passport restores the identity from a session cookie. Password or role changes invalidate previous sessions.

## What the five tables represent

| Table | Administrator CRUD and relationships |
| --- | --- |
| `Restaurants` | Manage restaurant details. Deleting a restaurant clears the optional user link |
| `Users` | Manage identity, email, role, profile, optional restaurant and password changes. A LEFT JOIN keeps unlinked users visible. Unique email and nullable bcrypt hash support inactive legacy records |
| `dish` | Manage menu descriptions, categories and prices. Referenced dishes are protected by a foreign key |
| `order_` | Manage individual lines keyed by `(order_id, user_id, dish_id)`. Keep the same total and date on all lines of a logical order. Quantity defaults to one |
| `serve` | Assign a staff member (`user_id`) to a customer (`user_id_1`). The pair is the key. Editing replaces the pair atomically |

The last administrator with credentials cannot be removed or demoted. Resolve service links before changing roles. Foreign keys protect linked users and dishes. Passwords are write-only. Leave the password field empty during an ordinary edit.

## Checkout and reporting

Use **My orders → New order**. Select up to 20 units per dish, a positive table number and a billing address. The payment is simulated. The API takes the customer from Passport, merges repeated dishes, locks the customer and menu prices, calculates in cents and writes every line in one transaction. The confirmation shows the server amount.

A draft carries a UUID in tab-specific session storage. Repeating the same request for the same customer returns the existing receipt. A different payload with that key receives 409. If the connection fails, check **My orders** and retry the unchanged draft. A new draft, a missing key or deleting the stored lines removes this protection. Administrator edits can cause a replay conflict. There is no separate payment ledger.

At `/admin` the dashboard reads overview, dishes, categories, customers, restaurant activity, staff assignments and daily activity. Clear the inclusive date filters to include historical data. CTEs group by `(order_id, user_id)` before summing the full amount once. Line quantities still add up across dishes. LEFT JOINs include inactive entities. Window functions calculate ranks and proportions. A separate quality query flags inconsistent orders. See [the SQL guide](docs/STATISTICS.md).

Recorded values describe orders. The model stores neither payment settlement nor historical dish prices or assignment changes. Restaurant attribution follows each customer's current link. Customers can have several staff members, so staff spending overlaps.

## Verification

Run the following sequentially from the repository root with other writers idle. Read [test isolation and permissions](webapp_serverside/README.md#tests) first.

```powershell
Set-Location .\webapp_serverside
npm.cmd test
npm.cmd run test:statistics:mysql
npm.cmd run test:final:mysql
npm.cmd run test:serve:mysql
Set-Location ..\webapp_clientside
npm.cmd run lint -- --no-fix
npm.cmd run build
```

The service suite temporarily writes unused pairs in local Restaurant and checks cleanup. The final regression suite creates and removes its own local database. Browser testing is separate. Use the [demo guide](docs/DEMO.md) with a disposable copy for write demonstrations.

This project targets a local examination environment. In-memory sessions disappear on restart. A public deployment needs a persistent session store, HTTPS, configured origins and operational protections such as login rate limiting. The production build may warn about the restaurant photograph's size.
