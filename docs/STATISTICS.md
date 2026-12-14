# Matking statistics

For setup, use the [Windows guide](../README.md). The dashboard requires MySQL 8 and the upgraded schema. Public registration creates customers only. Use a provisioned administrator to open [the dashboard](http://localhost:8081/admin).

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

## Statistics test coverage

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

The following cases are covered.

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

### Persistent and browser verification

See the [backend test guide](../webapp_serverside/README.md#tests) for the service suite's temporary assignment writes and optional private login checks. The final regression suite also verifies a two-dish checkout in a disposable schema and reconciles the dashboard after simultaneous requests. Use the [browser walkthrough](DEMO.md) for a separate end-to-end demonstration.
