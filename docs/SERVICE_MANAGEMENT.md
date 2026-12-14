# Service management · Sprint 2

The fifth table, `serve`, records which staff members are assigned to which customers. A staff member can have several customers, and a customer can have several staff members. Each row represents one link. There is no order ID, date, rating or review on this table.

| Column | Meaning | Reference |
| --- | --- | --- |
| `user_id` | Staff member | `Users.user_id` |
| `user_id_1` | Customer | `Users.user_id` |

The composite primary key `(user_id, user_id_1)` prevents duplicate pairs while allowing either ID to appear in other pairs. Both IDs are needed for a detail lookup, edit or deletion. The API calls them `staffId` and `customerId`. Deleting a link leaves both users and their orders intact.

## Reading and writing a link

The Express router checks the session role. The controller checks that the two IDs are different positive integers in the MySQL INT range. The repository binds values to SQL placeholders. For example, the detail lookup uses the following join.

```sql
SELECT staff.user_name AS staffName, customer.user_name AS customerName,
       r.rest_name AS restaurantName
FROM serve AS s
JOIN Users AS staff ON staff.user_id = s.user_id
JOIN Users AS customer ON customer.user_id = s.user_id_1
LEFT JOIN Restaurants AS r ON r.rest_id = staff.rest_id
WHERE s.user_id = ? AND s.user_id_1 = ?;
```

The two aliases give each side of the relationship its own name and role. The restaurant belongs to the staff member. A LEFT JOIN preserves a link even when that restaurant is missing. The selectors read directly from Users so people without restaurants remain eligible.

For a new or replacement pair, the repository locks both selected users with `FOR SHARE` inside a transaction and checks their current roles. Editing uses one `UPDATE` that sets both key columns and matches the old pair. A conflicting key raises a duplicate error and rolls back. The previous pair remains in place. The database enforces uniqueness even if two requests arrive together.

## Role policy

| Role after trimming and ignoring case | Assignment eligibility |
| --- | --- |
| Client, customer | Customer |
| Livreur, Delivery driver | Staff member |
| administrator, admin | Manages links through the existing administrator middleware. Excluded from both selectors |
| Other | Excluded from new assignments |

The migrated local database inspected on 14 December 2026 had ten links, six Client users, four Livreur users (3, 5, 7 and 9) and a separate administrator (11). The original initialization SQL labels those four historical staff users as administrators. The live roles were preserved. Existing links remain visible even if a role later changes. A replacement must meet the current policy. Service assignments never grant login privileges. No migration or initialization script is needed.

## HTTP interface

All paths below start with `/api/serve`. The Vue client sends the session cookie with `credentials: 'include'`. Responses use `Cache-Control: no-store`.

| Method and path | Session | Success |
| --- | --- | --- |
| GET / | Administrator | 200, all links with staff ID, name and role, customer ID and name, and staff restaurant name |
| GET /options | Administrator | 200, eligible staff and customer lists with only IDs and names |
| GET /:staffId/:customerId | Administrator | 200, one link |
| POST / | Administrator | 201, new link |
| PUT /:staffId/:customerId | Administrator | 200, replacement link |
| DELETE /:staffId/:customerId | Administrator | 204, empty body |
| GET /me | Customer | 200, own team with staff IDs, names and restaurant names |

POST and PUT take a JSON body such as `{"staffId":3,"customerId":6}`. The PUT path identifies the old pair. The customer endpoint is registered first and always uses `req.user.user_id` restored by Passport. Supplying another ID in the query string has no effect. Responses omit contact and authentication fields.

Invalid IDs, nonexistent users and unsuitable roles return 400. Missing sessions return 401, wrong roles 403, missing assignments 404 and duplicate pairs 409. An empty team returns an empty list.

## Demonstration

1. Start MySQL with the migrated Restaurant database and the existing backend configuration. From `webapp_serverside` run `npm.cmd start`. From `webapp_clientside` in another terminal run `npm.cmd run serve -- --host localhost --port 8081`. Skip these commands when both servers are already running.
2. Open [Sign in](http://localhost:8081/login) as an administrator. On [Admin Dashboard](http://localhost:8081/admin) choose **All time**. Note the service count, recorded order value and the staff table. Click the service count or **Service Assignments** in the navbar.
3. On [Service Assignments](http://localhost:8081/admin/serve), search by staff or customer and filter by staff restaurant. Clear both filters and choose **Show** for an existing pair. Leave the original pairs unchanged.
4. Choose **Add assignment**. On the inspected baseline, staff #3 with customer #6 and staff #5 with customer #1 were unused. Check both pairs are still free before using them. Select the first pair and save. Reload to show persistence. Try adding it again to demonstrate the duplicate message.
5. Refresh the dashboard. The count should increase by one. The assigned staff member gains that customer's orders and recorded spending. Customers can appear under multiple staff members, so staff amounts overlap. They describe customer activity and cannot be summed as staff revenue. Global order counts and recorded value stay unchanged.
6. In the list, **Edit** the new link to the second unused pair. The count stays the same and the two staff rows update. **Show** displays the replacement. Use a separate private browser window to sign in as the linked customer and open [My Service Team](http://localhost:8081/servers). Only that customer's staff appear. Trying the admin URL redirects the customer.
7. Return to the administrator window. **Delete** only the link created for the demonstration. Confirm, reload the team page and refresh the dashboard. The original count, staff figures and order totals should return.

A customer needs an active login. The inspected local database had no credentialed Client. If you manage demo customer #1, run `node scripts/restaurant-account.js customer 1` once from `webapp_serverside` and follow the hidden prompts. This activates the existing customer and keeps their assignments. Use an existing login if already configured. A newly registered customer starts with an empty team.

## Verification

Run the following commands from their respective folders.

| Folder | Command | Coverage |
| --- | --- | --- |
| webapp_clientside | `npm.cmd run lint -- --no-fix` | Vue and JavaScript lint |
| webapp_clientside | `npm.cmd run build` | Production compilation |
| webapp_serverside | `npm.cmd test` | Statistics unit tests with doubles |
| webapp_serverside | `npm.cmd run test:statistics:mysql` | Existing isolated MySQL fixtures and HTTP sessions |
| webapp_serverside | `npm.cmd run test:serve:mysql` | Opt-in persistent assignment writes and dashboard comparisons |

Run the last command on local Restaurant with other writers idle. It needs an administrator and two unused pairs with different staff and customers. The test substitutes only the initial email lookup with temporary in-memory credentials. It runs bcrypt, Passport session restoration, role middleware, Express HTTP routes and real service and statistics SQL. No account is created or changed. It compares all dashboard sections, verifies the original pairs and five table checksums after cleanup, and checks for orphaned links. On the inspected data the count moved from 10 to 11, stayed at 11 after editing and returned to 10. Recorded order value stayed at €222.

The existing public registration flow allows choosing an administrator role and some older CRUD routes lack authorization. The new routes enforce their own role checks. Address the older access controls before exposing this application publicly.
