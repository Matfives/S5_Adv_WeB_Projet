
<template>
  <div class="order-payment">
    <h1>Order Payment</h1>

    <div v-if="draft">
      <h2>Order summary</h2>

      <ul class="summary">
        <li v-for="item in draft.items" :key="item.dish_id">
          <span>{{ item.quantity || 1 }} × {{ item.dish_name }}</span>
          <span>
            {{ ((item.quantity || 1) * item.dish_price).toFixed(2) }} EUR
          </span>
        </li>
      </ul>

      <div class="total">
        <strong>Total: {{ total.toFixed(2) }} EUR</strong>
      </div>

      <button @click="pay" :disabled="loading">
        {{ loading ? 'Processing...' : 'Pay now' }}
      </button>

      <p v-if="error" class="error">{{ error }}</p>

      <div v-if="confirmation" class="success">
        <p>Payment successful!</p>

        <router-link :to="{ name: 'MyOrders' }">
          See my orders
        </router-link>
      </div>
    </div>

    <p v-else>No order found.</p>
  </div>
</template>

<script>
import { authState } from '@/services/auth'
import { apiSend } from '@/services/api'

export default {
  name: 'OrderPaymentView',

  data() {
    return {
      draft: null,
      confirmation: null,
      loading: false,
      error: null,
      auth: authState
    }
  },

  computed: {
    total() {
      const cents = this.draft
        ? this.draft.items.reduce(
            (sum, item) =>
              sum + Math.round(item.dish_price * 100) * (item.quantity || 1),
            0
          )
        : 0

      return cents / 100
    }
  },

  created() {
    const savedDraft = localStorage.getItem('orderDraft')

    if (savedDraft) {
      this.draft = JSON.parse(savedDraft)
    }
  },

  methods: {
    async pay() {
      if (!this.draft || !this.draft.items.length) {
        this.error = 'Your order is empty.'
        return
      }

      this.loading = true
      this.error = null

      try {
        this.confirmation = await apiSend('POST', '/orders/checkout', {
          user_id: this.auth.currentUser.user_id,
          items: this.draft.items.map(item => ({
            dish_id: item.dish_id,
            quantity: item.quantity || 1
          })),
          order_table: this.draft.order_table,
          order_AdressBill: this.draft.order_AdressBill
        })

        localStorage.removeItem('orderDraft')

      } catch (error) {
        console.error('Payment error:', error)
        this.error = 'Payment failed. Please try again.'
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.order-payment {
  max-width: 700px;
  margin: 40px auto;
  padding: 25px;
}

.summary {
  list-style: none;
  padding: 0;
}

.summary li {
  display: flex;
  justify-content: space-between;
  padding: 12px 0;
  border-bottom: 1px solid #ddd;
}

.total {
  text-align: right;
  margin: 25px 0;
  font-size: 20px;
}

button {
  padding: 12px 25px;
  background: #42b983;
  color: white;
  border: none;
  border-radius: 5px;
  cursor: pointer;
}

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.error {
  color: red;
}

.success {
  margin-top: 20px;
  color: green;
}
</style>
