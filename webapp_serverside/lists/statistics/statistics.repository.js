const pool = require('../../config/database');

// Shared by all eight SELECTs so every section uses the same order definition.
// Never SUM(order_finalSum) over dish lines: checkout repeats the full total.
// Collapse ALL lines first, THEN filter the logical order's earliest known date.
const ORDER_CTES = `
  WITH logical_orders AS (
    SELECT order_id, user_id,
           COUNT(*) AS lineCount,
           SUM(order_quantity) AS totalQuantity,
           COUNT(DISTINCT order_finalSum) AS distinctTotals,
           COUNT(order_finalSum) AS totalLines,
           MIN(order_finalSum) AS minTotal,
           MAX(order_finalSum) AS maxTotal,
           CASE
             WHEN COUNT(order_finalSum) = COUNT(*)
                  AND COUNT(DISTINCT order_finalSum) = 1
             THEN MIN(order_finalSum)
             ELSE NULL
           END AS recordedValue,
           MIN(order_date) AS orderDate,
           COUNT(DISTINCT order_date) AS distinctDates,
           COUNT(order_date) AS datedLines
    FROM order_
    GROUP BY order_id, user_id
  ), filtered_orders AS (
    SELECT * FROM logical_orders
    WHERE (? IS NULL OR orderDate >= ?)
      AND (? IS NULL OR orderDate <= ?)
  ), filtered_lines AS (
    SELECT line.order_id, line.user_id, line.dish_id, line.order_quantity
    FROM order_ AS line
    JOIN filtered_orders AS orders
      ON orders.order_id = line.order_id AND orders.user_id = line.user_id
  ), customer_totals AS (
    -- One row per account BEFORE joining restaurants or service assignments.
    SELECT user_id, COUNT(*) AS orderCount,
           COUNT(recordedValue) AS valuedOrderCount,
           COALESCE(SUM(recordedValue), 0) AS totalRecordedSpending,
           ROUND(AVG(recordedValue), 2) AS averageOrderValue
    FROM filtered_orders
    GROUP BY user_id
  )
`;

// Inventory/association counts are all-time; order metrics respect the filter.
const OVERVIEW_SQL = `${ORDER_CTES}
  SELECT
    (SELECT COUNT(*) FROM Restaurants) AS restaurants,
    (SELECT COUNT(*) FROM Users) AS users,
    (SELECT COUNT(*) FROM dish) AS dishes,
    (SELECT COUNT(*) FROM serve) AS serviceAssignments,
    (SELECT COUNT(DISTINCT customer.user_id)
     FROM Users AS customer
     JOIN filtered_orders AS orders ON orders.user_id = customer.user_id
     WHERE LOWER(TRIM(customer.user_type)) IN ('customer', 'client')) AS customersWithOrders,
    COALESCE(SUM(lineCount), 0) AS orderLines,
    COUNT(*) AS logicalOrders,
    COALESCE(SUM(totalQuantity), 0) AS totalQuantity,
    COALESCE(SUM(recordedValue), 0) AS totalRecordedOrderValue,
    ROUND(AVG(recordedValue), 2) AS averageOrderValue,
    COUNT(recordedValue) AS valuedOrderCount,
    COALESCE(SUM(distinctTotals > 1), 0) AS inconsistentTotalOrders,
    COALESCE(SUM(totalLines < lineCount), 0) AS missingTotalOrders,
    COALESCE(SUM(recordedValue IS NULL), 0) AS unvaluedOrderCount,
    COALESCE(SUM(distinctDates > 1), 0) AS inconsistentDateOrders,
    COALESCE(SUM(datedLines < lineCount), 0) AS missingDateOrders,
    COALESCE(SUM(distinctTotals > 1 OR totalLines < lineCount
                 OR distinctDates > 1 OR datedLines < lineCount), 0) AS problemOrderCount
  FROM filtered_orders
`;

const DISHES_SQL = `${ORDER_CTES}, dish_totals AS (
    SELECT dish.dish_id AS dishId, dish.dish_name AS dishName,
           dish.dish_type AS category,
           COALESCE(SUM(line.order_quantity), 0) AS totalQuantity,
           COUNT(DISTINCT line.order_id, line.user_id) AS orderCount
    FROM dish
    LEFT JOIN filtered_lines AS line ON line.dish_id = dish.dish_id
    GROUP BY dish.dish_id, dish.dish_name, dish.dish_type
  )
  SELECT dish_totals.*,
         DENSE_RANK() OVER (ORDER BY totalQuantity DESC) AS popularityRank,
         COALESCE(ROUND(100.0 * totalQuantity /
           NULLIF(SUM(totalQuantity) OVER (), 0), 2), 0) AS quantityShare
  FROM dish_totals
  ORDER BY totalQuantity DESC, orderCount DESC, dishId
`;

const CUSTOMERS_SQL = `${ORDER_CTES}
  SELECT customer.user_id AS userId, customer.user_name AS customerName,
         COALESCE(totals.orderCount, 0) AS orderCount,
         COALESCE(totals.valuedOrderCount, 0) AS valuedOrderCount,
         COALESCE(totals.totalRecordedSpending, 0) AS totalRecordedSpending,
         totals.averageOrderValue,
         DENSE_RANK() OVER (
           ORDER BY COALESCE(totals.totalRecordedSpending, 0) DESC
         ) AS spendingRank
  FROM Users AS customer
  LEFT JOIN customer_totals AS totals ON totals.user_id = customer.user_id
  WHERE LOWER(TRIM(customer.user_type)) IN ('customer', 'client')
  ORDER BY totalRecordedSpending DESC, orderCount DESC, userId
`;

const RESTAURANTS_SQL = `${ORDER_CTES}
  SELECT restaurant.rest_id AS restaurantId, restaurant.rest_name AS restaurantName,
         COUNT(DISTINCT customer.user_id) AS customerCount,
         COALESCE(SUM(totals.orderCount), 0) AS orderCount,
         COALESCE(SUM(totals.valuedOrderCount), 0) AS valuedOrderCount,
         COALESCE(SUM(totals.totalRecordedSpending), 0) AS totalRecordedOrderValue,
         -- Weighted average: divide by valued orders, not by customers.
         ROUND(SUM(totals.totalRecordedSpending) /
           NULLIF(SUM(totals.valuedOrderCount), 0), 2) AS averageOrderValue
  FROM Restaurants AS restaurant
  LEFT JOIN Users AS customer
    ON customer.rest_id = restaurant.rest_id
   AND LOWER(TRIM(customer.user_type)) IN ('customer', 'client')
  LEFT JOIN customer_totals AS totals ON totals.user_id = customer.user_id
  GROUP BY restaurant.rest_id, restaurant.rest_name
  ORDER BY totalRecordedOrderValue DESC, restaurantId
`;

const CATEGORIES_SQL = `${ORDER_CTES}, category_totals AS (
    SELECT COALESCE(NULLIF(TRIM(dish.dish_type), ''), 'Uncategorized') AS category,
           COUNT(DISTINCT dish.dish_id) AS dishCount,
           COUNT(DISTINCT CASE WHEN line.order_id IS NOT NULL
                              THEN dish.dish_id END) AS orderedDishCount,
           COALESCE(SUM(line.order_quantity), 0) AS totalQuantity,
           COUNT(DISTINCT line.order_id, line.user_id) AS orderCount
    FROM dish
    LEFT JOIN filtered_lines AS line ON line.dish_id = dish.dish_id
    GROUP BY category
  )
  SELECT category_totals.*,
         DENSE_RANK() OVER (ORDER BY totalQuantity DESC) AS popularityRank,
         COALESCE(ROUND(100.0 * totalQuantity /
           NULLIF(SUM(totalQuantity) OVER (), 0), 2), 0) AS quantityShare
  FROM category_totals
  ORDER BY totalQuantity DESC, category
`;

const SERVICE_SQL = `${ORDER_CTES}
  SELECT staff.user_id AS staffId, staff.user_name AS staffName,
         restaurant.rest_id AS restaurantId, restaurant.rest_name AS restaurantName,
         COUNT(DISTINCT customer.user_id) AS assignedCustomerCount,
         COALESCE(SUM(totals.orderCount), 0) AS orderCount,
         COALESCE(SUM(totals.valuedOrderCount), 0) AS valuedOrderCount,
         COALESCE(SUM(totals.totalRecordedSpending), 0) AS totalRecordedSpending
  FROM serve AS assignment
  JOIN Users AS staff ON staff.user_id = assignment.user_id
  JOIN Users AS customer ON customer.user_id = assignment.user_id_1
  LEFT JOIN Restaurants AS restaurant ON restaurant.rest_id = staff.rest_id
  LEFT JOIN customer_totals AS totals ON totals.user_id = customer.user_id
  -- The serve primary key makes each staff/customer pair unique. Orders have
  -- already been reduced to one row per customer, so amounts cannot multiply.
  GROUP BY staff.user_id, staff.user_name, restaurant.rest_id, restaurant.rest_name
  ORDER BY totalRecordedSpending DESC, staffId
`;

const DAILY_SQL = `${ORDER_CTES}, daily_totals AS (
    SELECT orderDate, COUNT(*) AS orderCount,
           COUNT(recordedValue) AS valuedOrderCount,
           COALESCE(SUM(recordedValue), 0) AS totalRecordedOrderValue,
           ROUND(AVG(recordedValue), 2) AS averageOrderValue
    FROM filtered_orders
    GROUP BY orderDate
  )
  SELECT DATE_FORMAT(orderDate, '%Y-%m-%d') AS orderDate,
         orderCount, valuedOrderCount, totalRecordedOrderValue, averageOrderValue,
         ROUND(100.0 * orderCount / MAX(orderCount) OVER (), 2) AS activityPercent
  FROM daily_totals
  ORDER BY orderDate
`;

const QUALITY_SQL = `${ORDER_CTES}
  SELECT line.order_id AS orderId, line.user_id AS userId, COUNT(*) AS lineCount,
         COUNT(DISTINCT line.order_finalSum) AS distinctTotals,
         MIN(line.order_finalSum) AS minTotal, MAX(line.order_finalSum) AS maxTotal,
         COUNT(*) - COUNT(line.order_finalSum) AS missingTotalLines,
         COUNT(DISTINCT line.order_date) AS distinctDates,
         DATE_FORMAT(MIN(line.order_date), '%Y-%m-%d') AS firstDate,
         DATE_FORMAT(MAX(line.order_date), '%Y-%m-%d') AS lastDate,
         COUNT(*) - COUNT(line.order_date) AS missingDateLines
  FROM order_ AS line
  JOIN filtered_orders AS orders
    ON orders.order_id = line.order_id AND orders.user_id = line.user_id
  GROUP BY line.order_id, line.user_id
  -- HAVING tests the whole logical order, including NULLs ignored by DISTINCT.
  HAVING COUNT(DISTINCT line.order_finalSum) > 1
      OR COUNT(line.order_finalSum) < COUNT(*)
      OR COUNT(DISTINCT line.order_date) > 1
      OR COUNT(line.order_date) < COUNT(*)
  ORDER BY orderId, userId
  LIMIT 50
`;

async function getDashboard({ startDate = null, endDate = null } = {}) {
  const connection = await pool.getConnection();
  try {
    // All panels see one InnoDB snapshot even if checkout runs during refresh.
    await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const params = [startDate, startDate, endDate, endDate];
    const select = async sql => (await connection.query(sql, params))[0];
    const overview = (await select(OVERVIEW_SQL))[0];
    const bestSellingDishes = await select(DISHES_SQL);
    const customers = await select(CUSTOMERS_SQL);
    const restaurants = await select(RESTAURANTS_SQL);
    const categories = await select(CATEGORIES_SQL);
    const serviceAssignments = await select(SERVICE_SQL);
    const dailyActivity = await select(DAILY_SQL);
    const qualityOrders = await select(QUALITY_SQL);
    await connection.commit();
    return { overview, bestSellingDishes, customers, restaurants, categories,
      serviceAssignments, dailyActivity, qualityOrders };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = { getDashboard };
