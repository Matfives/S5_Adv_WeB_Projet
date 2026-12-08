<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">MY ACCOUNT</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">New order</h1>
        <router-link :to="{ name: 'MyOrders' }" class="crud-button crud-button-secondary">Back to my orders</router-link>
      </div>

      <p v-if="!isCustomer" class="crud-panel">Only logged-in customers can place an order.</p>
      <p v-else-if="loading" class="crud-panel" role="status">Loading dishes...</p>
      <p v-else-if="error" class="crud-panel" role="alert">{{ error }}</p>
      <form v-else class="crud-panel" @submit.prevent="validateOrder">
        <h2 class="section-title">1. Choose your dishes</h2>
        <div class="dish-list">
          <div v-for="dish in dishes" :key="dish.dish_id" class="dish-row" :class="{ selected: quantityOf(dish) > 0 }">
            <div class="dish-info">
              <strong>{{ dish.dish_name }}</strong>
              <span class="dish-meta">{{ dish.dish_type }} · {{ dish.dish_price.toFixed(2) }} EUR</span>
            </div>
            <div v-if="quantityOf(dish) === 0">
              <button type="button" class="crud-button crud-button-secondary" @click="setQuantity(dish, 1)">Add</button>
            </div>
            <div v-else class="quantity-controls">
              <button type="button" class="crud-button crud-button-secondary" :aria-label="`Remove one ${dish.dish_name}`" @click="setQuantity(dish, quantityOf(dish) - 1)">-</button>
              <span class="quantity" aria-live="polite">{{ quantityOf(dish) }}</span>
              <button type="button" class="crud-button crud-button-secondary" :aria-label="`Add one ${dish.dish_name}`" :disabled="quantityOf(dish) >= MAX_QUANTITY" @click="setQuantity(dish, quantityOf(dish) + 1)">+</button>
            </div>
          </div>
        </div>

        <h2 class="section-title">2. Delivery details</h2>
        <div class="crud-form-grid">
          <div class="crud-field">
            <label for="new-order-table">Table</label>
            <input id="new-order-table" v-model="form.order_table" type="number" min="1" step="1" required />
          </div>
          <div class="crud-field crud-field-wide">
            <label for="new-order-address">Billing address</label>
            <textarea id="new-order-address" v-model="form.order_AdressBill" rows="2" maxlength="50" required></textarea>
          </div>
        </div>

        <p class="order-total">
          {{ itemCount }} item{{ itemCount === 1 ? '' : 's' }} selected ·
          Total: <strong>{{ total.toFixed(2) }} EUR</strong>
        </p>
        <div class="crud-actions">
          <button type="submit" class="crud-button" :disabled="itemCount === 0">Validate order</button>
          <router-link :to="{ name: 'MyOrders' }" class="crud-button crud-button-secondary">Cancel</router-link>
        </div>
      </form>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { authState } from '@/services/auth'
import { apiGet } from '@/services/api'
import { getOrderDraft, saveOrderDraft } from '@/services/orderDraft'

const MAX_QUANTITY = 20

export default {
  name: 'CustomerOrderNewView',
  components: { Navbar },
  data() {
    return {
      auth: authState,
      MAX_QUANTITY,
      dishes: [],
      quantities: {},
      form: { order_table: '', order_AdressBill: '' },
      loading: true,
      error: ''
    }
  },
  computed: {
    isCustomer() {
      return this.auth.role === 'customer' && !!this.auth.currentUser
    },
    selectedDishes() {
      return this.dishes
        .filter(dish => this.quantityOf(dish) > 0)
        .map(dish => ({ ...dish, quantity: this.quantityOf(dish) }))
    },
    itemCount() {
      return this.selectedDishes.reduce((sum, dish) => sum + dish.quantity, 0)
    },
    total() {
      const cents = this.selectedDishes.reduce(
        (sum, dish) => sum + Math.round(dish.dish_price * 100) * dish.quantity, 0)
      return cents / 100
    }
  },
  async mounted() {
    if (!this.isCustomer) {
      this.loading = false
      return
    }
    try {
      this.dishes = (await apiGet('/dishes')) || []

      // Restore the draft when coming back from the payment page.
      const draft = getOrderDraft()
      if (draft) {
        const restored = {}
        for (const item of draft.items) {
          if (this.dishes.some(dish => dish.dish_id === item.dish_id)) {
            restored[item.dish_id] = Math.min(item.quantity || 1, MAX_QUANTITY)
          }
        }
        this.quantities = restored
        this.form.order_table = draft.order_table
        this.form.order_AdressBill = draft.order_AdressBill
      }
    } catch {
      this.error = 'Unable to load dishes. Check that the backend is running.'
    } finally {
      this.loading = false
    }
  },
  methods: {
    quantityOf(dish) {
      return this.quantities[dish.dish_id] || 0
    },
    setQuantity(dish, quantity) {
      const next = { ...this.quantities }
      const clamped = Math.max(0, Math.min(quantity, MAX_QUANTITY))
      if (clamped === 0) delete next[dish.dish_id]
      else next[dish.dish_id] = clamped
      this.quantities = next
    },
    validateOrder() {
      if (this.itemCount === 0) return
      saveOrderDraft({
        items: this.selectedDishes.map(dish => ({
          dish_id: dish.dish_id,
          dish_name: dish.dish_name,
          dish_price: dish.dish_price,
          quantity: dish.quantity
        })),
        order_table: this.form.order_table,
        order_AdressBill: this.form.order_AdressBill
      })
      this.$router.push({ name: 'OrderPayment' })
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
.section-title { font-size: 16px; font-weight: 500; margin: 0 0 12px; color: #444; }
.dish-list { display: grid; gap: 10px; margin-bottom: 28px; }
.dish-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 12px 15px; border: 1px solid #eae5de; border-radius: 6px; background: #fff; }
.dish-row.selected { border-color: #292929; background: #faf8f5; }
.dish-info { display: flex; flex-direction: column; gap: 4px; }
.dish-meta { font-size: 13px; color: #777; }
.quantity-controls { display: flex; align-items: center; gap: 10px; }
.quantity { min-width: 24px; text-align: center; font-weight: 500; }
.order-total { margin: 24px 0 16px; font-size: 15px; }
</style>