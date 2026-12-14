<template>
  <div class="page">
    <Navbar />
    <main class="content" :aria-busy="loading">
      <p class="subtitle">ADMINISTRATION · CHEZ MATKING</p>
      <div class="heading-row">
        <div>
          <h1>Admin Dashboard</h1>
          <p class="intro">Your menu, customers and recorded order activity, live from the database.</p>
        </div>
        <div class="update-info" aria-live="polite">
          <span class="live-label">{{ loading ? 'Updating…' : 'Database analytics' }}</span>
          <span v-if="dashboard">Last updated {{ timestamp(dashboard.generatedAt) }}</span>
          <span v-else>No successful update yet</span>
        </div>
      </div>

      <form class="filter-panel" @submit.prevent="loadDashboard">
        <div class="date-field">
          <label for="statistics-start">From</label>
          <input id="statistics-start" v-model="startDate" type="date" min="1000-01-01" :max="endDate || '9999-12-31'" :disabled="loading" />
        </div>
        <div class="date-field">
          <label for="statistics-end">To</label>
          <input id="statistics-end" v-model="endDate" type="date" :min="startDate || '1000-01-01'" max="9999-12-31" :disabled="loading" />
        </div>
        <button type="submit" class="button" :disabled="loading">{{ loading ? 'Refreshing…' : 'Refresh dashboard' }}</button>
        <button type="button" class="button secondary" :disabled="loading" @click="showAllTime">All time</button>
        <p>Leave dates blank to include historical orders. Inventory and assignment counts always show all records.</p>
      </form>

      <div v-if="error" class="status error" role="alert">
        <p>{{ error }}</p>
        <p v-if="dashboard">Showing the last successful update. Displayed period: {{ appliedPeriod }}.</p>
        <router-link v-if="accessDenied" to="/login">Sign in with an administrator account</router-link>
      </div>
      <p v-if="loading" class="status" role="status">Loading fresh database statistics…</p>

      <nav class="dashboard-grid" aria-label="Manage records">
        <router-link v-for="card in cards" :key="card.label" :to="card.to" class="dashboard-card">
          <h2>{{ card.label }}</h2><strong>{{ number(card.count) }}</strong>
          <p>{{ card.detail }}</p><span>View {{ card.label.toLowerCase() }} <span aria-hidden="true">↗</span></span>
        </router-link>
      </nav>

      <template v-if="dashboard">
        <div class="section-heading"><h2>Order overview</h2><p>{{ appliedPeriod }} · dates inclusive</p></div>
        <div class="kpi-grid">
          <article v-for="kpi in kpis" :key="kpi.label" class="kpi-card">
            <h3>{{ kpi.label }}</h3>
            <router-link v-if="kpi.to" :to="kpi.to" class="assignment-link" :aria-label="'Manage ' + kpi.value + ' service assignments'">
              <strong>{{ kpi.value }} <span aria-hidden="true">↗</span></strong>
            </router-link>
            <strong v-else>{{ kpi.value }}</strong>
            <p>{{ kpi.detail }}</p>
          </article>
        </div>
        <p class="metric-note">Recorded values count each order once. Orders with conflicting or missing totals are excluded from monetary sums and averages; their quantities and order counts remain included. A dash means no valid average is available.</p>

        <div v-if="overview.problemOrderCount" class="status warning" role="status">
          <h2>Order data needs review</h2>
          <p>{{ number(overview.problemOrderCount) }} logical orders have data issues: {{ number(overview.inconsistentTotalOrders) }} with conflicting totals, {{ number(overview.missingTotalOrders) }} with missing totals, {{ number(overview.inconsistentDateOrders) }} with different dates and {{ number(overview.missingDateOrders) }} with missing dates. These groups may overlap.</p>
          <p>{{ number(overview.unvaluedOrderCount) }} orders excluded from monetary metrics. The earliest known date places each order in a period; completely undated orders appear only in All time.</p>
          <details>
            <summary>Review affected orders (up to {{ dashboard.dataQuality.sampleLimit }} of {{ number(overview.problemOrderCount) }})</summary>
            <div class="table-scroll" role="region" aria-label="Order data issues" tabindex="0">
              <table>
                <thead><tr><th scope="col">Order / user</th><th scope="col">Lines</th><th scope="col">Total range</th><th scope="col">Missing totals</th><th scope="col">Date range</th><th scope="col">Missing dates</th></tr></thead>
                <tbody>
                  <tr v-for="order in dashboard.dataQuality.orders" :key="`${order.orderId}-${order.userId}`">
                    <th scope="row">{{ order.orderId }} / #{{ order.userId }}</th><td>{{ number(order.lineCount) }}</td>
                    <td>{{ money(order.minTotal) }} – {{ money(order.maxTotal) }}</td><td>{{ number(order.missingTotalLines) }}</td>
                    <td>{{ order.firstDate || 'Unknown' }} – {{ order.lastDate || 'Unknown' }}</td><td>{{ number(order.missingDateLines) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        </div>
        <p v-if="!overview.logicalOrders" class="status" role="status">No orders in this period. Inventory and customer associations are still shown. Choose All time to include historical records.</p>

        <div class="analytics-grid">
          <section class="panel" aria-labelledby="dishes-heading">
            <p class="eyebrow">MENU POPULARITY</p><h2 id="dishes-heading">Most ordered dishes</h2>
            <p class="panel-note">Ranked by quantity, with ties sharing a rank. Bars show each dish's share of all units ordered. Showing up to 10 dishes, including zero activity.</p>
            <p v-if="!dashboard.bestSellingDishes.length" class="empty">No dishes in the menu.</p>
            <ol v-else class="dish-list">
              <li v-for="dish in displayedDishes" :key="dish.dishId">
                <span class="rank">{{ dish.popularityRank }}</span>
                <div class="dish-info">
                  <div class="bar-label"><strong>{{ dish.dishName || 'Unnamed dish' }}</strong><span>{{ number(dish.totalQuantity) }} units</span></div>
                  <div class="bar-track" aria-hidden="true"><div class="bar-fill" :style="{ width: `${dish.quantityShare}%` }"></div></div>
                  <p>{{ dish.category || 'Uncategorized' }} · {{ number(dish.orderCount) }} orders · {{ number(dish.quantityShare) }}% of units</p>
                </div>
              </li>
            </ol>
          </section>

          <section class="panel" aria-labelledby="categories-heading">
            <p class="eyebrow">MENU MIX</p><h2 id="categories-heading">Dish categories</h2>
            <p class="panel-note">One order can contain several categories. Category order counts should not be added together.</p>
            <p v-if="!dashboard.categories.length" class="empty">No categories to display.</p>
            <div v-else class="table-scroll" role="region" aria-label="Category statistics" tabindex="0">
              <table>
                <thead><tr><th scope="col">Category / rank</th><th scope="col">Dishes ordered / menu</th><th scope="col">Units</th><th scope="col">Orders</th><th scope="col">Unit share</th></tr></thead>
                <tbody>
                  <tr v-for="category in dashboard.categories" :key="category.category">
                    <th scope="row">{{ category.category }} <span class="muted">#{{ category.popularityRank }}</span></th>
                    <td>{{ number(category.orderedDishCount) }} / {{ number(category.dishCount) }}</td><td>{{ number(category.totalQuantity) }}</td><td>{{ number(category.orderCount) }}</td>
                    <td><span>{{ number(category.quantityShare) }}%</span><div class="bar-track compact" aria-hidden="true"><div class="bar-fill" :style="{ width: `${category.quantityShare}%` }"></div></div></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel full-width" aria-labelledby="customers-heading">
            <p class="eyebrow">CUSTOMER ACTIVITY</p><h2 id="customers-heading">Best customers</h2>
            <p class="panel-note">Customer accounts ranked by recorded spending, including customers with no orders. Contact details are excluded.</p>
            <p v-if="!dashboard.customers.length" class="empty">No customer accounts to display.</p>
            <div v-else class="table-scroll" role="region" aria-label="Customer statistics" tabindex="0">
              <table>
                <thead><tr><th scope="col">Rank</th><th scope="col">Customer</th><th scope="col">Orders</th><th scope="col">Valued orders</th><th scope="col">Recorded spending</th><th scope="col">Average order</th></tr></thead>
                <tbody>
                  <tr v-for="customer in dashboard.customers" :key="customer.userId">
                    <td>#{{ customer.spendingRank }}</td><th scope="row">{{ customer.customerName || 'Unnamed customer' }}</th><td>{{ number(customer.orderCount) }}</td><td>{{ number(customer.valuedOrderCount) }}</td>
                    <td>{{ money(customer.totalRecordedSpending) }}</td><td>{{ money(customer.averageOrderValue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel full-width" aria-labelledby="restaurants-heading">
            <p class="eyebrow">RESTAURANT ASSOCIATIONS</p><h2 id="restaurants-heading">Restaurant customer activity</h2>
            <p class="panel-note">Orders from customers currently associated with each restaurant. These are not confirmed sales at the physical restaurant. Customers without a restaurant remain in the overview and customer table.</p>
            <p v-if="!dashboard.restaurants.length" class="empty">No restaurants to display.</p>
            <div v-else class="table-scroll" role="region" aria-label="Restaurant customer activity" tabindex="0">
              <table>
                <thead><tr><th scope="col">Restaurant</th><th scope="col">Associated customers</th><th scope="col">Orders</th><th scope="col">Valued orders</th><th scope="col">Recorded order value</th><th scope="col">Average order</th></tr></thead>
                <tbody>
                  <tr v-for="restaurant in dashboard.restaurants" :key="restaurant.restaurantId">
                    <th scope="row">{{ restaurant.restaurantName || 'Unnamed restaurant' }}</th><td>{{ number(restaurant.customerCount) }}</td><td>{{ number(restaurant.orderCount) }}</td><td>{{ number(restaurant.valuedOrderCount) }}</td>
                    <td>{{ money(restaurant.totalRecordedOrderValue) }}</td><td>{{ money(restaurant.averageOrderValue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel full-width" aria-labelledby="service-heading">
            <p class="eyebrow">SERVICE ASSOCIATIONS</p><h2 id="service-heading">Staff and assigned customers</h2>
            <p class="panel-note">Activity from assigned customers, not orders directly served by a staff member. A customer can appear under several staff members: never add these spending figures as global revenue. Restaurant refers to the staff member's current association.</p>
            <p v-if="!dashboard.serviceAssignments.length" class="empty">No service assignments to display.</p>
            <div v-else class="table-scroll" role="region" aria-label="Service assignment statistics" tabindex="0">
              <table>
                <thead><tr><th scope="col">Staff member</th><th scope="col">Associated restaurant</th><th scope="col">Assigned customers</th><th scope="col">Customer orders</th><th scope="col">Valued orders</th><th scope="col">Customer recorded spending</th></tr></thead>
                <tbody>
                  <tr v-for="staff in dashboard.serviceAssignments" :key="staff.staffId">
                    <th scope="row">{{ staff.staffName || 'Unnamed staff member' }}</th><td>{{ staff.restaurantName || 'No restaurant' }}</td><td>{{ number(staff.assignedCustomerCount) }}</td><td>{{ number(staff.orderCount) }}</td>
                    <td>{{ number(staff.valuedOrderCount) }}</td><td>{{ money(staff.totalRecordedSpending) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section class="panel full-width" aria-labelledby="daily-heading">
            <p class="eyebrow">ORDER HISTORY</p><h2 id="daily-heading">Daily order activity</h2>
            <p class="panel-note">Each logical order appears once on its earliest known date. Bar lengths compare daily order counts. Days without orders are omitted.</p>
            <p v-if="!dashboard.dailyActivity.length" class="empty">No daily activity in this period.</p>
            <div v-else class="table-scroll" role="region" aria-label="Daily order activity" tabindex="0">
              <table>
                <thead><tr><th scope="col">Date</th><th scope="col">Orders</th><th scope="col">Activity</th><th scope="col">Valued orders</th><th scope="col">Recorded order value</th><th scope="col">Average order</th></tr></thead>
                <tbody>
                  <tr v-for="day in dashboard.dailyActivity" :key="day.orderDate || 'undated'">
                    <th scope="row">{{ day.orderDate || 'Unknown date' }}</th><td>{{ number(day.orderCount) }}</td>
                    <td class="activity-cell"><div class="bar-track" aria-hidden="true"><div class="bar-fill" :style="{ width: `${day.activityPercent}%` }"></div></div></td>
                    <td>{{ number(day.valuedOrderCount) }}</td><td>{{ money(day.totalRecordedOrderValue) }}</td><td>{{ money(day.averageOrderValue) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>

<script>
/* eslint-env browser */
import Navbar from '@/components/Navbar.vue'
import { fetchDashboard } from '@/services/statistics'

const numberFormatter = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })
const currencyFormatter = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR' })

export default {
  name: 'AdminDashboardView',
  components: { Navbar },
  data() {
    return { dashboard: null, loading: false, error: '', accessDenied: false, startDate: '', endDate: '', requestController: null }
  },
  computed: {
    overview() { return this.dashboard ? this.dashboard.overview : {} },
    appliedPeriod() {
      const { startDate, endDate } = this.dashboard.filters
      return !startDate && !endDate ? 'All time' : `${startDate || 'Beginning of records'} to ${endDate || 'latest record'}`
    },
    cards() {
      return [
        { label: 'Restaurants', count: this.overview.restaurants, detail: 'All restaurant records', to: '/restaurants' },
        { label: 'Users', count: this.overview.users, detail: 'All user accounts', to: '/users' },
        { label: 'Dishes', count: this.overview.dishes, detail: 'All menu dishes', to: '/dishes' },
        { label: 'Orders', count: this.overview.logicalOrders, detail: this.dashboard ? `${this.number(this.overview.orderLines)} dish lines · displayed period` : 'Logical orders · displayed period', to: '/admin/orders' }
      ]
    },
    kpis() {
      return [
        { label: 'Recorded order value', value: this.money(this.overview.totalRecordedOrderValue), detail: `${this.number(this.overview.valuedOrderCount)} orders with usable totals` },
        { label: 'Average order value', value: this.money(this.overview.averageOrderValue), detail: 'Average of usable order totals' },
        { label: 'Quantities ordered', value: this.number(this.overview.totalQuantity), detail: 'Units across all selected dish lines' },
        { label: 'Customers with orders', value: this.number(this.overview.customersWithOrders), detail: 'Distinct customer accounts in period' },
        { label: 'Order lines', value: this.number(this.overview.orderLines), detail: 'One record per dish within an order' },
        { label: 'Service assignments', value: this.number(this.overview.serviceAssignments), detail: 'Manage service assignments', to: '/admin/serve' }
      ]
    },
    displayedDishes() { return this.dashboard.bestSellingDishes.slice(0, 10) }
  },
  mounted() { this.loadDashboard() },
  beforeUnmount() { if (this.requestController) this.requestController.abort() },
  methods: {
    number(value) { return value == null ? '—' : numberFormatter.format(value) },
    money(value) { return value == null ? '—' : currencyFormatter.format(value) },
    timestamp(value) { return new Date(value).toLocaleString('en-GB') },
    showAllTime() { this.startDate = ''; this.endDate = ''; this.loadDashboard() },
    async loadDashboard() {
      if (this.loading) return
      this.loading = true
      this.error = ''
      this.accessDenied = false
      const controller = new AbortController()
      this.requestController = controller
      try {
        const data = await fetchDashboard({ startDate: this.startDate, endDate: this.endDate }, controller.signal)
        if (!controller.signal.aborted) this.dashboard = data
      } catch (error) {
        if (error.name === 'AbortError') return
        this.accessDenied = error.status === 401 || error.status === 403
        if (this.accessDenied) this.dashboard = null
        this.error = this.accessDenied ? 'Your administrator session is unavailable. Sign in again to view statistics.' : `Unable to refresh statistics. ${error.message}`
      } finally {
        if (!controller.signal.aborted) { this.loading = false; this.requestController = null }
      }
    }
  }
}
</script>

<style scoped>
.page { min-height: 100vh; background: #f8f5f0; font-family: Arial, sans-serif; color: #292929; }
.content { max-width: 1240px; margin: auto; padding: 44px 24px 64px; }
.subtitle, .eyebrow { font-size: 11px; letter-spacing: 2px; color: #716758; }
.subtitle { margin: 0 0 12px; }
.heading-row, .section-heading { display: flex; justify-content: space-between; align-items: flex-start; flex-wrap: wrap; gap: 16px; }
h1 { font-size: 32px; font-weight: 500; margin: 0; }
.intro { font-size: 14px; color: #655f57; line-height: 1.6; margin: 10px 0 0; }
.update-info { display: flex; flex-direction: column; gap: 8px; font-size: 12px; color: #655f57; }
.live-label { color: #375446; font-size: 13px; }
.filter-panel { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 12px; padding: 20px; margin: 28px 0; border: 1px solid #e3dcd1; border-radius: 6px; background: #fff; }
.date-field { display: flex; flex-direction: column; gap: 7px; }
.date-field label { font-size: 12px; color: #655f57; }
.date-field input { border: 1px solid #cfc6ba; border-radius: 4px; background: #fff; padding: 9px 10px; font: inherit; font-size: 14px; color: #292929; min-height: 20px; }
.filter-panel p { flex-basis: 100%; margin: 2px 0 0; font-size: 12px; line-height: 1.6; color: #655f57; }
.button { border: 1px solid #292929; border-radius: 4px; background: #292929; color: #fff; padding: 11px 16px; cursor: pointer; font: inherit; font-size: 13px; }
.button:hover { background: #444; }
.button.secondary { background: #fff; border-color: #cfc6ba; color: #292929; }
.button:disabled { opacity: .6; cursor: wait; }
.button:focus-visible, input:focus-visible, a:focus-visible, summary:focus-visible, .table-scroll:focus-visible { outline: 2px solid #375446; outline-offset: 3px; }
.dashboard-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 0 0 32px; }
.dashboard-card { display: block; background: #fff; padding: 23px; border-radius: 6px; border: 1px solid #e3dcd1; color: #292929; text-decoration: none; }
.dashboard-card:hover { border-color: #76664e; }
.dashboard-card h2 { margin: 0 0 16px; font-size: 16px; font-weight: 500; }
.dashboard-card strong { display: block; font-size: 32px; font-weight: 500; font-variant-numeric: tabular-nums; }
.dashboard-card p { margin: 7px 0 22px; font-size: 12px; color: #655f57; line-height: 1.5; }
.dashboard-card > span { font-size: 12px; color: #655f57; }
.section-heading { align-items: center; margin-bottom: 16px; }
.section-heading h2 { font-size: 22px; font-weight: 500; margin: 0; }
.section-heading p { font-size: 12px; color: #655f57; margin: 0; }
.kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.kpi-card { background: #f0e9df; padding: 21px; border-radius: 6px; border: 1px solid #e3dcd1; }
.assignment-link { display: inline-block; color: inherit; text-underline-offset: 4px; }
.assignment-link span { font-size: 16px; }
.kpi-card h3 { margin: 0 0 12px; font-size: 13px; font-weight: 500; }
.kpi-card strong { display: block; font-size: 28px; font-weight: 500; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.kpi-card p { margin: 10px 0 0; font-size: 12px; color: #655f57; line-height: 1.5; }
.metric-note { font-size: 12px; color: #655f57; line-height: 1.7; margin: 16px 0 28px; }
.analytics-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px; }
.panel { min-width: 0; border: 1px solid #e3dcd1; border-radius: 6px; padding: 24px; background: #fff; }
.full-width { grid-column: 1 / -1; }
.eyebrow { margin: 0 0 8px; }
.panel h2 { font-size: 20px; font-weight: 500; margin: 0; }
.panel-note { font-size: 12px; color: #655f57; line-height: 1.7; margin: 12px 0 20px; }
.dish-list { list-style: none; padding: 0; margin: 0; }
.dish-list li { display: flex; align-items: flex-start; gap: 12px; padding: 13px 0; border-bottom: 1px solid #f0ebe4; }
.dish-list li:last-child { border-bottom: 0; }
.rank { display: inline-flex; align-items: center; justify-content: center; min-width: 28px; min-height: 28px; font-size: 12px; background: #f4f0eb; border-radius: 50%; }
.dish-info { flex: 1; min-width: 0; }
.bar-label { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 9px; font-size: 13px; }
.bar-label strong { font-weight: 500; overflow-wrap: anywhere; }
.bar-label span { color: #655f57; font-variant-numeric: tabular-nums; }
.bar-track { height: 7px; border-radius: 4px; background: #eee8df; overflow: hidden; }
.bar-fill { height: 100%; background: #706047; border-radius: 4px; }
.dish-info p { margin: 8px 0 0; font-size: 11px; color: #655f57; line-height: 1.5; }
.compact { width: 85px; margin-top: 6px; }
.table-scroll { overflow: auto; max-height: 420px; }
table { border-collapse: collapse; width: 100%; font-size: 13px; font-variant-numeric: tabular-nums; }
th, td { padding: 13px 12px; border-bottom: 1px solid #eee8df; text-align: left; white-space: nowrap; }
thead th { background: #f8f5f0; color: #655f57; font-size: 11px; font-weight: 500; position: sticky; top: 0; }
tbody th { font-weight: 500; }
tbody tr:last-child > * { border-bottom: 0; }
tbody tr:hover { background: #fcfaf7; }
.activity-cell { min-width: 120px; }
.muted { color: #655f57; font-size: 11px; margin-left: 6px; }
.status { padding: 18px 20px; margin: 0 0 24px; border: 1px solid #e3dcd1; border-left: 3px solid #706047; border-radius: 4px; font-size: 13px; line-height: 1.7; background: #fff; }
.status p { margin: 0 0 8px; }
.status p:last-child { margin-bottom: 0; }
.status h2 { font-size: 16px; font-weight: 500; margin: 0 0 8px; }
.error { border-color: #d7abab; background: #fff6f5; color: #862d2d; }
.error a { color: inherit; }
.warning { background: #fff9eb; border-color: #ddc492; }
summary { cursor: pointer; margin-top: 12px; }
.empty { padding: 18px; margin: 0; background: #f8f5f0; color: #655f57; font-size: 13px; line-height: 1.6; }
@media (max-width: 1000px) {
  .dashboard-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .analytics-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .content { padding: 28px 16px 44px; }
  h1 { font-size: 27px; }
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kpi-card, .dashboard-card { padding: 17px; }
  .kpi-card strong { font-size: 23px; }
  .panel { padding: 18px; }
  .filter-panel { padding: 16px; }
  .date-field { flex: 1 1 100%; }
  .date-field input { width: 100%; box-sizing: border-box; min-height: 40px; }
  .filter-panel .button { flex: 1; }
  .dashboard-grid { gap: 12px; }
}
@media (max-width: 360px) {
  .kpi-grid, .dashboard-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
