const repository = require('./statistics.repository');

// Only transport conversion here: every count, sum, average and rank is SQL.
// mysql2 returns DECIMAL (including SUM/AVG) as strings by default.
const NUMERIC_FIELDS = new Set([
  'restaurants', 'users', 'dishes', 'orderLines', 'logicalOrders',
  'serviceAssignments', 'customersWithOrders', 'totalRecordedOrderValue',
  'averageOrderValue', 'totalQuantity', 'valuedOrderCount',
  'inconsistentTotalOrders', 'missingTotalOrders', 'unvaluedOrderCount',
  'inconsistentDateOrders', 'missingDateOrders', 'problemOrderCount',
  'dishId', 'orderCount', 'popularityRank', 'quantityShare', 'userId',
  'totalRecordedSpending', 'spendingRank', 'restaurantId', 'customerCount',
  'dishCount', 'orderedDishCount', 'staffId', 'assignedCustomerCount',
  'activityPercent', 'lineCount', 'distinctTotals', 'minTotal', 'maxTotal',
  'missingTotalLines', 'distinctDates', 'missingDateLines'
]);

function formatRow(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key, value !== null && NUMERIC_FIELDS.has(key) ? Number(value) : value
  ]));
}

function parseDateFilters(query) {
  const invalid = message => {
    const error = new Error(message);
    error.status = 400;
    throw error;
  };

  if (Object.keys(query).some(key => !['startDate', 'endDate'].includes(key))) {
    invalid('Only startDate and endDate query parameters are supported.');
  }

  const filters = { startDate: null, endDate: null };
  for (const key of Object.keys(filters)) {
    if (query[key] === undefined) continue;
    const value = query[key];
    // Validate real calendar dates, not just their shape; reject arrays too.
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
        value < '1000-01-01' || value > '9999-12-31') {
      invalid(`${key} must be a real date in YYYY-MM-DD format (years 1000–9999).`);
    }
    const parsed = new Date(`${value}T00:00:00.000Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
      invalid(`${key} must be a real calendar date in YYYY-MM-DD format.`);
    }
    filters[key] = value;
  }
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    invalid('startDate must be on or before endDate.');
  }
  return filters;
}

async function getDashboard(req, res, next) {
  res.set('Cache-Control', 'no-store');
  try {
    const filters = parseDateFilters(req.query);
    const data = await repository.getDashboard(filters);
    res.json({
      generatedAt: new Date().toISOString(),
      filters,
      overview: formatRow(data.overview),
      bestSellingDishes: data.bestSellingDishes.map(formatRow),
      customers: data.customers.map(formatRow),
      restaurants: data.restaurants.map(formatRow),
      categories: data.categories.map(formatRow),
      serviceAssignments: data.serviceAssignments.map(formatRow),
      dailyActivity: data.dailyActivity.map(formatRow),
      dataQuality: {
        // The total count is in overview.problemOrderCount, even above this cap.
        sampleLimit: 50,
        orders: data.qualityOrders.map(formatRow)
      }
    });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ error: error.message });
    if (error.code === 'ER_BAD_FIELD_ERROR' || error.code === 'ER_NO_SUCH_TABLE') {
      return res.status(503).json({
        error: 'Statistics require the current project database schema, including order_.order_quantity. See docs/STATISTICS.md for the safe migration proposal.'
      });
    }
    next(error);
  }
}

module.exports = { getDashboard, parseDateFilters };
