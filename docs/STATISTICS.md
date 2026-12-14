# Matking statistics — Sprint 1

Implemented on `feature/admin-statistics`, 14 December 2026. No commit, push,
branch switch, initialization script execution, or persistent schema/data change
was performed. The UML PDF and existing checkout semantics are unchanged.

## Local database discrepancy: resolve before the normal demonstration

Read-only inspection found MySQL **8.0.45**, database `restaurant`. Its five
tables each contained 10 records, but it does **not** match the checked-in
`Restaurant_Poisson_Sieux.sql`:

| Item | Observed local schema | Required project schema |
| --- | --- | --- |
| `order_.order_quantity` | Missing | `INT NOT NULL DEFAULT 1` |
| `order_` primary key | `(user_id, dish_id)` | `(order_id, user_id, dish_id)` |
| `order_.order_id` | Nullable | `VARCHAR(50) NOT NULL` |
| `Users.user_email` | Missing | Unique, non-null `VARCHAR(100)` |
| `Users.user_password_hash` | Missing | Non-null `VARCHAR(255)` |
| `Users.rest_id` | Non-null | Nullable |
| `Users.user_name` | Nullable | Non-null in the current SQL file |

The current Passport login cannot work against these missing authentication
columns. Statistics also require actual recorded quantities; substituting an
invented quantity would hide the mismatch. A statistics query encountering a
missing table/column returns HTTP 503 with a schema explanation. A failure during
Passport deserialization can occur earlier, in the existing authentication code.

### Safe migration proposal — documentation only, nothing executed

1. Stop application writes and make a verified backup of data and schema. Read
   `SHOW CREATE TABLE Users` and `SHOW CREATE TABLE order_` on the intended
   database. Review foreign keys and indexes before preparing any ALTERs.
2. Audit legacy `order_id` values for NULL/empty values and reconcile them with
   actual order records. Do not invent order identities or group by `order_id`
   alone. Check uniqueness of `(order_id, user_id, dish_id)`.
3. Add `order_quantity` through a reviewed additive migration. Backfill `1` only
   after confirming legacy rows each represent one unit; otherwise reconcile
   quantities first. Final target is `INT NOT NULL DEFAULT 1`. Current prices
   and repeated order totals cannot reliably reconstruct historical quantities.
4. Ensure standalone indexes support the `user_id` and `dish_id` foreign keys
   before replacing the old primary key. Make verified order IDs non-null and
   replace the key with `(order_id, user_id, dish_id)`. Preserve every row and
   foreign key; do not recreate or drop the table. The new key allows the same
   customer to order a dish again in another order.
5. Add email/hash columns as **nullable during the transition**. Populate real,
   unique account emails and bcrypt hashes through a trusted account setup
   process. Do not publish, guess or assign shared default credentials. After
   reconciliation, enforce uniqueness/non-null constraints. Review missing
   names before making `user_name` non-null.
6. Make `Users.rest_id` nullable. Separately review the existing restaurant
   foreign key against the intended `ON DELETE SET NULL` definition; retain
   referential integrity throughout the migration.
7. Compare before/after record counts and keys, verify login, run the tests below
   and then perform the normal live dashboard demonstration.

MySQL DDL is not generally undone by rolling back a transaction. Prepare and
review the migration separately; the destructive initialization SQL is not a
migration and must not be used to update an existing database.

## Endpoint and request flow

```text
GET /api/statistics/dashboard[?startDate=2024-01-10&endDate=2024-01-14]
  -> statistics.routes.js: existing requireRole('administrator')
  -> statistics.controller.js: validation + JSON numeric conversion
  -> statistics.repository.js: MySQL CTEs and aggregates
  -> controller -> Vue dashboard
```

| Result | HTTP status |
| --- | --- |
| Authenticated administrator | 200 |
| No authenticated session | 401 |
| Authenticated customer | 403 |
| Invalid date/query parameters | 400 |
| Required statistics table/column missing | 503 |
| Other database/server failure | 500, generic error |

`startDate` and `endDate` are optional, inclusive dates. Either boundary may be
omitted. With neither present, **all history** is included, including the 2024
seed dates. Accepted format is a real `YYYY-MM-DD` calendar date, years
1000–9999. Impossible dates, empty values, arrays/duplicate parameters, reversed
ranges and unknown parameters are rejected. Values are bound to four `?`
placeholders, never interpolated into SQL.

The frontend uses `credentials: 'include'` and `cache: 'no-store'`. The response
also has `Cache-Control: no-store`. Existing dish and restaurant GET routes
remain public. Statistics return names and necessary record IDs, without
emails, password hashes, telephone numbers, cities, birthdates or billing
addresses.

Response structure:

```json
{
  "generatedAt": "<ISO timestamp after the queries complete>",
  "filters": { "startDate": null, "endDate": null },
  "overview": {},
  "bestSellingDishes": [],
  "customers": [],
  "restaurants": [],
  "categories": [],
  "serviceAssignments": [],
  "dailyActivity": [],
  "dataQuality": { "sampleLimit": 50, "orders": [] }
}
```

Counts, amounts, percentages and ranks are JSON numbers. Missing averages and
dates are `null`. `generatedAt` is the response generation time, not the time
of the last database write. Errors do not return substitute statistics.

## Order identity, consistency and dates

One logical order is **`(order_id, user_id)`**. A dish line has the additional
`dish_id` key. A quantity of 3 is three units on one line, not three orders.
The seed reuses order IDs for different customers; these are distinct orders.

`ORDER_CTES` in the repository defines four reusable steps:

1. `logical_orders` groups **all** lines by both order keys. It counts lines,
   sums quantities and checks distinct totals, non-null totals and dates.
2. `filtered_orders` applies dates to each complete logical order.
3. `filtered_lines` joins selected orders back to their lines on **both** keys,
   for dish/category quantities and popularity.
4. `customer_totals` reduces selected orders to **one row per account** before
   restaurant and service joins. This is the second important aggregation level.

An order has a usable `recordedValue` only when every line has a non-null total
and there is exactly one distinct total. SQL then selects that agreed value
once using `MIN`. This is not a policy of silently choosing a minimum/maximum
when values disagree: conflicting or missing totals produce `NULL` instead.
Zero is a valid recorded total. `SUM` and `AVG` skip unusable totals, while order
counts and quantities still include those orders. Empty sums return 0; averages
with no usable orders remain NULL and display as a dash.

Example: customer A's two lines repeat €30 and customer B has one line with
the same order ID and €40. There are **two logical orders, three lines and €70**
of recorded value. Summing raw line totals would incorrectly produce €100.

The date for an order is its **earliest non-null line date**. Different/missing
dates are reported. Grouping happens before filtering so a filter cannot split
an inconsistent order into apparently consistent partial orders. An order with
no known date appears in an `orderDate: null` daily bucket for All time and is
excluded when either date boundary is supplied. Days with no orders are omitted.

## Metrics and the eight SQL queries

All queries are named and commented in
[`statistics.repository.js`](../webapp_serverside/lists/statistics/statistics.repository.js).
JavaScript converts transport types and formats the display; it does not compute
business statistics. Even the chart percentages come from SQL.

### 1. `OVERVIEW_SQL`

| Field | Business meaning / SQL |
| --- | --- |
| `restaurants`, `users`, `dishes` | All-time table record counts; users include staff/admin accounts |
| `serviceAssignments` | All-time count of `serve` staff/customer pairs |
| `orderLines` | `SUM(lineCount)` for selected logical orders |
| `logicalOrders` | `COUNT(*)` of selected logical orders |
| `customersWithOrders` | Distinct selected ordering accounts whose normalized type is `customer` or `client` |
| `totalQuantity` | Sum of all selected `order_quantity` values |
| `totalRecordedOrderValue` | Sum of usable logical order values, each once |
| `averageOrderValue` | `AVG(recordedValue)`, rounded to two decimals |
| `valuedOrderCount` | Count of orders supplying a usable monetary value; the average denominator |
| `inconsistentTotalOrders` | Orders with more than one distinct non-null total |
| `missingTotalOrders` | Orders with at least one NULL total, including all-NULL totals |
| `unvaluedOrderCount` | Orders excluded from monetary sums/averages |
| `inconsistentDateOrders` | Orders with more than one distinct non-null date |
| `missingDateOrders` | Orders with at least one NULL date |
| `problemOrderCount` | Orders with any total/date issue, counted once even when issues overlap |

Scalar subqueries count inventory and associations independently, avoiding a
five-table Cartesian multiplication. A Users/order join counts active customer
accounts. Other overview order metrics include orders belonging to **any user
type**; manually created administrator orders are therefore not discarded.

### 2. `DISHES_SQL`

`dish LEFT JOIN filtered_lines` retains unused dishes. `SUM(order_quantity)`
returns `totalQuantity`, and `COUNT(DISTINCT order_id, user_id)` returns the
number of logical orders containing the dish. Grouping includes dish ID, name
and type. Results contain `dishId`, `dishName`, `category`, quantities/counts,
`popularityRank` and `quantityShare`.

`DENSE_RANK() OVER (ORDER BY totalQuantity DESC)` gives equal quantities the
same rank without gaps. `SUM(totalQuantity) OVER ()` supplies the denominator
for unit share, with `NULLIF`/`COALESCE` protecting empty activity. Ordering by
quantity, order count and ID gives deterministic display order. The API returns
all dishes; the dashboard shows the first ten. No current menu price is used to
estimate historical revenue.

### 3. `CUSTOMERS_SQL`

`Users AS customer LEFT JOIN customer_totals` includes customer/client accounts
with zero orders and with `rest_id = NULL`. Fields are `userId`,
`customerName`, `orderCount`, `valuedOrderCount`, `totalRecordedSpending`,
`averageOrderValue` and `spendingRank`. `DENSE_RANK` ranks spending, sharing
ranks for equal amounts. Name/ID are used for identification without contact
data. Administrators do not appear in this customer-role table.

### 4. `RESTAURANTS_SQL`

`Restaurants LEFT JOIN Users AS customer LEFT JOIN customer_totals` groups by
restaurant. The customer-role condition is in the JOIN, not WHERE, so restaurants
without customers survive. Each customer's orders are aggregated before the
join. Fields are `restaurantId`, `restaurantName`, `customerCount`, `orderCount`,
`valuedOrderCount`, `totalRecordedOrderValue` and `averageOrderValue`.

The average is **sum of recorded spending / sum of valued order counts**,
not an average of customer averages. For example, €40 across two orders plus
€40 across one order yields €80 / 3 = €26.67.

These are **orders from currently associated customers**, not confirmed sales
at the physical restaurant. Orders have no restaurant foreign key. Customers
with no restaurant remain in overview/customer figures but cannot contribute
to a restaurant row. Changing a customer's association reattributes their
historical activity in this report.

### 5. `CATEGORIES_SQL`

`dish LEFT JOIN filtered_lines` groups by normalized `dish_type` (NULL/blank
types display as `Uncategorized`). Fields: `category`, `dishCount` (distinct
menu dishes), `orderedDishCount` (distinct dishes with selected orders),
`totalQuantity`, distinct logical `orderCount`, `popularityRank`, `quantityShare`.
`COUNT(DISTINCT ...)` prevents a popular dish appearing several times from
inflating catalogue size. Windows rank categories and calculate unit share.
An order containing two dishes of one category counts once in that category;
an order spanning categories appears in each, so category order counts are
not additive. Category quantities partition the ordered units.

### 6. `SERVICE_SQL`

```text
serve AS assignment
  JOIN Users AS staff       ON staff.user_id = assignment.user_id
  JOIN Users AS customer    ON customer.user_id = assignment.user_id_1
  LEFT JOIN Restaurants     ON restaurant.rest_id = staff.rest_id
  LEFT JOIN customer_totals ON totals.user_id = customer.user_id
```

This uses all five business tables (orders through the CTE) and Users twice
with distinct roles. `COUNT(DISTINCT customer.user_id)` counts assigned
customers. The unique `serve` pair and one-row-per-account `customer_totals`
ensure each customer's aggregate is added once per staff member. A direct
join to raw order lines would repeat order totals and association counts.

Fields: `staffId`, `staffName`, nullable `restaurantId`/`restaurantName`,
`assignedCustomerCount`, `orderCount`, `valuedOrderCount`,
`totalRecordedSpending`. The restaurant is the staff member's current
association. A NULL restaurant or an assigned customer without orders is valid.
Only users with assignments get rows. `serve` determines the two roles; it has
no staff-role constraint, and the query does not invent one or discard stored
associations based on account type.

These orders are **associated-customer activity**, not orders directly served
by that staff member. A customer can have several assigned staff members.
Never add staff spending figures together as global revenue.

### 7. `DAILY_SQL`

Groups selected logical orders by canonical `orderDate` and returns
`orderDate`, `orderCount`, `valuedOrderCount`, `totalRecordedOrderValue` and
`averageOrderValue`. `MAX(orderCount) OVER ()` calculates `activityPercent`
relative to the busiest displayed day for the CSS bars. DATE_FORMAT produces
date-only strings without JavaScript timezone shifts.

### 8. `QUALITY_SQL`

Joins complete selected orders back to their lines and uses `GROUP BY` and
**HAVING** to select conflicting/missing totals or dates. `COUNT(DISTINCT)`
alone ignores NULLs, so comparison of `COUNT(column)` with `COUNT(*)` is also
required. Returns `orderId`, `userId`, `lineCount`, `distinctTotals`,
`minTotal`, `maxTotal`, `missingTotalLines`, `distinctDates`, `firstDate`,
`lastDate`, `missingDateLines`.

The first 50 affected logical orders are returned in a stable key order, without
billing/contact data. Overview counts still include **every** issue. The UI
shows this cap and the total affected count; issue groups may overlap.

## Snapshot, dashboard behavior and limitations

The repository acquires one connection and runs all eight SELECTs within an
InnoDB **REPEATABLE READ, READ ONLY consistent snapshot**. This prevents a
concurrent checkout from causing different panels to observe different committed
states. Success commits; failures roll back; the connection is always released.
This assumes the five real tables use InnoDB, as the inspected local tables do.

The Options API dashboard keeps the existing four navigation cards, fetching
fresh data on every mount and on Refresh. Blank dates default to All time;
All time clears both controls and refreshes. There is no polling or push feed.
The pending fetch is aborted on unmount. During an ordinary refresh failure,
the last successful data remains visible with an explicit stale-data message
and its applied period. On 401/403 it is cleared. Initial failure shows unknown
counts as dashes. Loading and empty states never substitute JSON fixtures.

The cream/charcoal Matking identity is retained, with responsive grids, readable
CSS bars, keyboard-focusable scrolling tables, labels and status messages. The
frontend service honours the same `VUE_APP_API_URL` origin as authentication.
No chart, ORM or other dependency was added.

Remaining model/application limits:

- Recorded totals are not confirmed payments, refunds, net sales or staff sales.
  There is no historical item-price snapshot. Current menu prices are never
  multiplied by past quantities as a revenue figure.
- Current roles, categories and associations classify historical activity;
  the model stores no association/category history.
- SQL uses exact DECIMAL arithmetic; the API converts results to JavaScript
  numbers for the existing application. Very large amounts beyond safe numeric
  precision would require a decimal-string transport policy.
- Eight readable queries repeat the shared aggregation. They are appropriate
  for this project; large datasets would need query-plan review, pagination and
  measured indexing. No index/schema changes are part of this sprint.
- The pre-existing public registration accepts administrator roles and the
  existing CRUD routes do not consistently enforce roles. The new statistics
  router enforces the requested middleware, but this sprint does not harden the
  application's account-provisioning policy or refactor other routes.
- The local schema migration above remains outstanding. Do not present the
  temporary test dataset as the user's existing database contents.

## Tests and observed results — 14 December 2026

### Unit tests (test doubles; no MySQL assertions)

`npm.cmd test` checks calendar/range validation, rejected duplicate/injection
input, the existing role middleware using mock requests, controller numeric/null
conversion and errors, parameter binding, and commit/rollback/release behavior
using a mock connection. These tests are explicitly labelled as mocked where
applicable.

### Real MySQL + real HTTP/authentication, isolated fixtures

`npm.cmd run test:statistics:mysql` connects to the configured MySQL server and
creates **connection-local TEMPORARY** tables. The initialization script is
never executed. Only pool allocation is substituted to pin Express, Passport,
CRUD and repository requests to this session. Login uses actual bcrypt and
Passport; HTTP requests use real session cookies.

MySQL cannot reopen a temporary table several times in one query, including
self-joins/reused CTEs. The test-only adapter therefore reads the actual
temporary rows and binds them to typed **JSON_TABLE source CTEs** with the five
table names. The production statistics CTEs, joins, bound dates and arithmetic
then execute unchanged in MySQL. JavaScript does not calculate the expected
business results for the endpoint. Authentication/CRUD use the temporary tables
directly. This validates SQL semantics against controlled rows, not query plans
against persistent production tables. Temporary tables do not validate the
production foreign key constraints or concurrent checkout/snapshot behavior.

The test cases cover:

- Administrator 200, visitor 401, customer 403; public dishes/restaurants 200.
- Two lines repeating €30 plus another customer using the same order ID with
  €40: distinct logical orders, no duplicated totals, correct quantities.
- The complete baseline fixture: **3 restaurants, 6 users, 4 dishes, 5 order
  lines, 4 logical orders, 5 assignments, 3 ordering customers, 11 units,
  €95 recorded value and €23.75 average**.
- Zero-activity dishes/restaurants/customers, customers and staff with NULL
  restaurant links, weighted averages and tied ranks.
- Five-table service joins: staff totals €95 and €40 for overlapping customers
  remain non-additive, rather than multiplying line totals.
- Category distinct-order counts, shares and daily values.
- Inclusive/open date ranges, invalid/injection input and empty future periods.
- REST dish creation/deletion immediately changes the count from 4 to 5 to 4.
- Conflicting totals, partial/all-NULL totals, valid zero totals, mixed dates,
  undated orders and filtering whole orders before joining lines.
- A 55-problem-order dataset returns 50 samples but reports all 55 issues.
- Privacy field exclusion and empty inventory/order sections.

Closing the session removes all temporary records. Before/after
`CHECKSUM TABLE ... EXTENDED` comparisons assert that all five persistent tables
are unchanged. The test account needs SELECT and CREATE TEMPORARY TABLES access;
no database-creation or persistent DDL privileges are required.

### Actual local database and browser checks

- Against the **unmodified, older local schema**: health 200; public dishes 200
  (10 records); public restaurants 200 (10 records); unauthenticated statistics
  401. Successful authenticated statistics on these persistent tables remains
  blocked by the documented schema discrepancy.
- Edge loaded the production Vue build on a temporary local preview with the
  same real MySQL fixture/session setup. Administrator login, all analytics
  sections, correct baseline KPIs, tied ranks and inactive records were observed.
  Refresh updated the timestamp. A screenshot verified the cream/charcoal layout
  and responsive two-column record cards in a roughly 770px-wide window.
- Native date-input automation did not successfully enter a range. Computer Use
  then stopped when the user pressed Escape. Browser date filtering, mobile
  layouts and browser error/empty/session-expiry states were **not** fully
  verified; date and empty/error logic have the API/unit coverage above.
- The temporary preview was stopped and its persistent-checksum comparison
  passed. Its temporary launcher was removed. No preview/test fallback exists
  in the production frontend or server.
- Frontend lint passed with `--no-fix`; production build passed. The build has
  one existing asset-size warning for the 367 KiB restaurant image.
- JavaScript syntax checks and `git diff --check` passed.

Final verification: **8/8 unit runner tests passed** (including two transaction
subtests), and **13/13 MySQL/HTTP runner tests passed** (12 scenario subtests
plus their parent). Neither run skipped any tests. All seven backend JavaScript
files passed `node --check`; frontend lint/build and `git diff --check` passed.

## Demonstration for 17 December 2026

1. Resolve the local schema discrepancy through the separate reviewed migration.
   Start MySQL and both application processes, then sign in with a real existing
   administrator account. Open `/admin`.
2. Choose All time to include historical records. Explain the difference between
   logical orders, dish lines and quantities, then show the overview KPIs.
3. Show `ORDER_CTES`. Explain the two-column order key, why repeated totals cannot
   be summed directly, and why missing/conflicting totals are reported/excluded.
4. Show dish/customer ties from DENSE_RANK, zero-activity rows retained by LEFT
   JOIN, category distinct counts and daily logical-order grouping.
5. Walk through `SERVICE_SQL`: two Users aliases, serve pairs, staff restaurant,
   customer-level aggregation. Explain why customer overlap prevents adding staff
   amounts together. Contrast restaurant association activity with physical sales.
6. In a disposable demo workflow, create an unused dish through the normal UI,
   return to the dashboard and observe the count increase. Delete only that test
   dish afterwards and refresh. Re-entering the dashboard also fetches fresh data.
7. Show a multi-dish checkout in a disposable demo dataset: one logical order,
   several lines, one total and summed quantities. Use the isolated integration
   tests to demonstrate conflicting totals and unusual dates without corrupting
   real records. The test fixtures are not a production data source.
8. Show historical date filtering and the empty state for a future period. Show
   the 401/403 integration checks, then explain the current schema/security limits
   candidly. Do not change real historical orders just for the demonstration.

For the checked-in seed **on a matching schema**, reading the supplied INSERTs
gives 10 logical orders (despite 5 distinct order ID strings), 10 lines, 10 units,
€222 recorded value, €22.20 average, 6 ordering customers and 10 assignments.
Those are expectations from the SQL file, not a claim that the older local
database has been migrated or that the initialization script was executed.

## Files and run commands

Created:

- `webapp_serverside/lists/statistics/statistics.routes.js`
- `webapp_serverside/lists/statistics/statistics.controller.js`
- `webapp_serverside/lists/statistics/statistics.repository.js`
- `webapp_clientside/src/services/statistics.js`
- `webapp_serverside/test/statistics.test.js`
- `webapp_serverside/test/statistics.mysql.test.js`
- `webapp_serverside/test/helpers/statistics-fixture.js`
- `docs/STATISTICS.md`

Modified:

- `webapp_serverside/server.js`: register statistics; export the app without
  listening when imported by tests (`npm start` still listens normally).
- `webapp_serverside/package.json`: native Node unit/MySQL test commands.
- `webapp_clientside/src/views/AdminDashboardView.vue`: API-based analytics UI.

No dependencies or lockfiles changed. The new functionality consists of the
protected dashboard endpoint, seven analytics sections plus data-quality
reporting, validated dates, all-time defaults, live navigation/KPIs, CSS charts,
refresh/timestamps and request/loading/error/empty handling.

SQL techniques used: multiple JOINs, Users self-join aliases, LEFT JOIN, two
levels of GROUP BY, HAVING, multi-column COUNT(DISTINCT), scalar subqueries,
SUM, AVG, MIN/MAX, CASE, COALESCE/NULLIF, shared CTEs, DENSE_RANK and aggregate
window functions, parameter binding and a read-only consistent transaction.

Use the existing `.env` without printing or overwriting its credentials. The
normal application needs the matching schema and a real administrator account.
Dependencies are already installed locally; on a fresh checkout run `npm.cmd ci`
inside each application directory first. Node 24 was used for this verification.

Backend — PowerShell terminal 1:

```powershell
cd C:\Users\mathp\Documents\GitHub\S5_Adv_WeB_Projet\webapp_serverside
npm.cmd start
```

Frontend — PowerShell terminal 2 (8081 avoids the observed unrelated 8080 listener):

```powershell
cd C:\Users\mathp\Documents\GitHub\S5_Adv_WeB_Projet\webapp_clientside
npm.cmd run serve -- --port 8081
```

Open `http://localhost:8081/login`, then `/admin`. The default API origin is
`http://localhost:9000`. If deliberately changing the backend origin, set
`VUE_APP_API_URL` to that origin before starting/building Vue; it is shared by
the statistics and authentication services. Allowed CORS origins remain the
existing `http://localhost:8080` and `http://localhost:8081`.

Checks — from their respective directories:

```powershell
# webapp_serverside
npm.cmd test
npm.cmd run test:statistics:mysql

# webapp_clientside
npm.cmd run lint -- --no-fix
npm.cmd run build
```
