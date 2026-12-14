<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">MY ORDERS</p>
      <div class="crud-toolbar"><h1 class="crud-heading">Simulated payment</h1></div>
      <section v-if="confirmation" class="crud-panel" role="status">
        <h2>Order confirmed</h2>
        <p class="reference">{{ confirmation.order_id }}</p>
        <p><strong>Confirmed total — {{ confirmation.order_finalSum.toFixed(2) }} EUR</strong></p>
        <p>No money was charged.</p>
        <router-link to="/my-orders" class="crud-button">See my orders</router-link>
      </section>
      <section v-else-if="draft" class="crud-panel">
        <h2>Order summary</h2>
        <ul>
          <li v-for="item in draft.items" :key="item.dish_id">
            <span>{{ item.quantity }} × {{ item.dish_name }}</span>
            <span>{{ (item.quantity * item.dish_price).toFixed(2) }} EUR</span>
          </li>
        </ul>
        <p><strong>Estimated total — {{ total.toFixed(2) }} EUR</strong></p>
        <p class="crud-note">The current menu prices apply at confirmation. No money will be charged.</p>
        <div class="crud-actions">
          <button type="button" class="crud-button" @click="pay" :disabled="loading">
            {{ loading ? 'Confirming…' : 'Confirm simulated payment' }}
          </button>
          <router-link v-if="!loading" to="/my-orders/new" class="crud-button crud-button-secondary">Edit order</router-link>
        </div>
        <p v-if="error" class="crud-status" role="alert">{{ error }}</p>
      </section>
      <section v-else class="crud-panel">
        <p>No order is awaiting payment.</p>
        <router-link to="/my-orders" class="crud-button">See my orders</router-link>
      </section>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { authState } from '@/services/auth'
import { apiSend } from '@/services/api'
import { getOrderDraft, clearOrderDraft } from '@/services/orderDraft'

export default {
  name: 'OrderPaymentView',
  components: { Navbar },
  data() {
    return { draft: getOrderDraft(authState.currentUser.user_id), confirmation: null, loading: false, error: '' }
  },
  computed: {
    total() {
      return this.draft.items.reduce((sum, item) => sum + Math.round(item.dish_price * 100) * item.quantity, 0) / 100
    }
  },
  methods: {
    async pay() {
      if (this.loading || this.confirmation || !this.draft) return
      this.loading = true
      this.error = ''
      const { checkoutId, items, order_table, order_AdressBill } = this.draft
      try {
        this.confirmation = await apiSend('POST', '/orders/checkout', {
          checkoutId, order_table, order_AdressBill,
          items: items.map(({ dish_id, quantity }) => ({ dish_id, quantity }))
        })
        this.draft = null
        clearOrderDraft(checkoutId)
      } catch (error) {
        this.error = error.message + ' Check My orders or retry this same draft.'
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
h2 { font-size: 20px; }
.reference { overflow-wrap: anywhere; }
ul { padding: 0; }
li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; padding: 12px 0; border-bottom: 1px solid #eee; }
</style>
