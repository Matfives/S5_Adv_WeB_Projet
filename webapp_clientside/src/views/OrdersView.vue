<template>
  <div class="page">
    <Navbar />
    <main class="content">
      <p class="subtitle">{{ isAdmin ? 'ORDER DIRECTORY' : 'MY ACCOUNT' }}</p>
      <div class="crud-toolbar">
        <h2>{{ isAdmin ? 'Orders' : 'My orders' }}</h2>
        <router-link v-if="isAdmin" :to="{ name: 'AdminOrderNew' }" class="crud-button">Add new order</router-link>
        <router-link v-else-if="isCustomer" :to="{ name: 'CustomerOrderNew' }" class="crud-button">New order</router-link>
      </div>

      <p v-if="loading" class="crud-note" role="status">Loading orders...</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <template v-else>
        <p class="record-count">
          {{ orderRows.length }} order record{{ orderRows.length === 1 ? '' : 's' }}
        </p>

        <p v-if="orderRows.length" class="crud-note">Each row is one dish. The full order total repeats for every dish in the same order.</p>
        <p v-if="orderRows.length === 0" class="empty-state">
          {{ isAdmin ? 'No orders to display.' : 'You have no orders yet.' }}
        </p>
        <div v-else class="table-wrapper" role="region" aria-label="Orders table" tabindex="0">
          <table class="orders-table">
            <thead>
              <tr>
                <th scope="col">Order ID</th>
                <th v-if="isAdmin" scope="col">Customer</th>
                <th scope="col">Dish</th>
                <th scope="col">Qty</th>
                <th scope="col">Date</th>
                <th scope="col">Time</th>
                <th scope="col">Table</th>
                <th scope="col">Billing address</th>
                <th scope="col">Order total</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="order in orderRows" :key="`${order.order_id}-${order.user_id}-${order.dish_id}`">
                <td>{{ order.order_id }}</td>
                <td v-if="isAdmin">{{ order.customerName }}</td>
                <td>{{ order.dishName }}</td>
                <td>{{ order.order_quantity }}</td>
                <td>{{ order.order_date }}</td>
                <td>{{ order.order_hour }}</td>
                <td>{{ order.order_table }}</td>
                <td>{{ order.order_AdressBill }}</td>
                <td>{{ order.order_finalSum == null ? '—' : order.order_finalSum.toFixed(2) + ' EUR' }}</td>
                <td>
                  <div class="crud-actions">
                    <router-link :to="orderLocation(isAdmin ? 'AdminOrderDetail' : 'MyOrderDetail', order)" class="crud-button crud-button-secondary">Show</router-link>
                    <router-link v-if="isAdmin" :to="orderLocation('AdminOrderEdit', order)" class="crud-button crud-button-secondary">Edit</router-link>
                    <button v-if="isAdmin" type="button" class="crud-button crud-button-secondary" @click="removeOrder(order)">Delete</button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </main>
  </div>
</template>

<script>
/* eslint-env browser */
import Navbar from '@/components/Navbar.vue'
import { authState } from '@/services/auth'
import { apiGet, apiSend } from '@/services/api'
import { orderLocation } from '@/services/orderRecords'

export default {
  name: 'OrdersView',
  components: { Navbar },
  data() {
    return {
      auth: authState,
      orders: [],
      loading: true,
      error: ''
    }
  },
  computed: {
    isAdmin() {
      return this.auth.role === 'admin'
    },
    isCustomer() {
      return this.auth.role === 'customer' && !!this.auth.currentUser
    },
    orderRows() { return this.orders }
  },
  async mounted() {
    try {
      this.orders = (await apiGet('/orders')) || []
    } catch (error) {
      this.error = error.message
    } finally {
      this.loading = false
    }
  },
  methods: {
    orderLocation,
    async removeOrder(order) {
      if (!window.confirm(`Delete order ${order.order_id} (${order.dishName})?`)) return
      try {
        await apiSend('DELETE', `/orders/${encodeURIComponent(order.order_id)}/${order.user_id}/${order.dish_id}`)
        this.orders = this.orders.filter(o => !(
          o.order_id === order.order_id && o.user_id === order.user_id && o.dish_id === order.dish_id
        ))
      } catch (e) {
        window.alert(e.message)
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
.page { min-height: 100vh; background: #f8f5f0; font-family: Arial, sans-serif; color: #292929; }
.content { max-width: 1100px; margin: auto; padding: 50px 20px; }
.subtitle { font-size: 11px; letter-spacing: 3px; color: #777; margin-bottom: 5px; }
h2 { font-size: 28px; font-weight: 500; margin: 0; }
.record-count { font-size: 13px; color: #777; margin-bottom: 15px; }
.empty-state { background: white; padding: 25px; border: 1px solid #eae5de; border-radius: 6px; color: #777; font-size: 14px; }
.table-wrapper { width: 100%; overflow-x: auto; background: white; border: 1px solid #eae5de; border-radius: 6px; }
.orders-table { width: 100%; min-width: 850px; border-collapse: collapse; font-size: 14px; }
.orders-table th, .orders-table td { padding: 12px 15px; text-align: left; border-bottom: 1px solid #eee; white-space: nowrap; }
.orders-table td:first-child { white-space: normal; overflow-wrap: anywhere; min-width: 130px; max-width: 220px; }
.orders-table th { background: #f4f0eb; font-weight: 500; color: #444; }
.orders-table tbody tr:last-child td { border-bottom: none; }
.orders-table tbody tr:hover { background: #faf8f5; }
.orders-table .crud-actions { flex-wrap: nowrap; }
</style>
