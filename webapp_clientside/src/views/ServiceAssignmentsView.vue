<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">ADMINISTRATION</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">Service Assignments</h1>
        <router-link to="/admin/serve/new" class="crud-button">Add assignment</router-link>
      </div>
      <p v-if="loading" class="crud-note" role="status">Loading assignments…</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <p v-else-if="!rows.length" class="crud-panel">No service assignments yet. Add one to connect a staff member and a customer.</p>
      <template v-else>
        <div class="crud-form-grid">
          <div class="crud-field">
            <label for="search">Staff or customer name</label>
            <input id="search" type="search" v-model.trim="search" placeholder="Search by name" />
          </div>
          <div class="crud-field">
            <label for="restaurant">Staff restaurant</label>
            <select id="restaurant" v-model="restaurant">
              <option value="">All restaurants</option>
              <option v-for="name in restaurants" :key="name" :value="name">{{ name }}</option>
            </select>
          </div>
        </div>
        <p role="status" class="crud-note">{{ filtered.length }} of {{ rows.length }} assignments</p>
        <p v-if="deleteError" class="crud-status" role="alert">{{ deleteError }}</p>
        <div v-if="filtered.length" class="table-wrap" role="region" aria-label="Service assignments" tabindex="0">
          <table>
            <thead>
              <tr><th scope="col">Staff member</th><th scope="col">Restaurant</th><th scope="col">Customer</th><th scope="col">Actions</th></tr>
            </thead>
            <tbody>
              <tr v-for="row in filtered" :key="row.staffId + '-' + row.customerId">
                <th scope="row">{{ row.staffName }}<small>{{ row.staffRole }}</small></th>
                <td>{{ row.restaurantName || 'No restaurant' }}</td>
                <td>{{ row.customerName }}</td>
                <td>
                  <div class="crud-actions">
                    <router-link :to="link('ServiceAssignmentDetail', row)" class="crud-button crud-button-secondary">Show</router-link>
                    <router-link :to="link('ServiceAssignmentEdit', row)" class="crud-button crud-button-secondary">Edit</router-link>
                    <button class="crud-button crud-button-secondary" :disabled="!!removing" @click="remove(row)">
                      {{ removing === row ? 'Deleting…' : 'Delete' }}
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="crud-panel">No assignments match these filters.</p>
      </template>
    </main>
  </div>
</template>

<script>
/* eslint-env browser */
import Navbar from '@/components/Navbar.vue'
import { assignmentPath, serveRequest } from '@/services/serve'

export default {
  name: 'ServiceAssignmentsView',
  components: { Navbar },
  data() {
    return { rows: [], search: '', restaurant: '', loading: true, error: '', removing: null, deleteError: '' }
  },
  computed: {
    restaurants() {
      return [...new Set(this.rows.map(row => row.restaurantName || 'No restaurant'))].sort()
    },
    filtered() {
      const term = this.search.toLowerCase()
      return this.rows.filter(row =>
        (!this.restaurant || (row.restaurantName || 'No restaurant') === this.restaurant) &&
        [row.staffName, row.customerName].some(name => name.toLowerCase().includes(term))
      )
    }
  },
  async mounted() {
    try {
      this.rows = await serveRequest()
    } catch (error) {
      this.error = error.message
    } finally {
      this.loading = false
    }
  },
  methods: {
    link(name, { staffId, customerId }) {
      return { name, params: { staffId, customerId } }
    },
    async remove(row) {
      if (!window.confirm(`Remove ${row.staffName} from ${row.customerName}'s service team? Both accounts will be kept.`)) return
      this.removing = row
      this.deleteError = ''
      try {
        await serveRequest(assignmentPath(row), 'DELETE')
        this.rows = this.rows.filter(item => item !== row)
        if (!this.restaurants.includes(this.restaurant)) this.restaurant = ''
      } catch (error) {
        this.deleteError = error.message
      } finally {
        this.removing = null
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
.crud-content { max-width: 1050px; }
.table-wrap { overflow-x: auto; background: white; border: 1px solid #eae5de; border-radius: 6px; }
table { width: 100%; border-collapse: collapse; font-size: 14px; }
th, td { padding: 14px 16px; text-align: left; }
thead { background: #f0e9df; }
tbody tr { border-top: 1px solid #eee; }
tbody tr:hover { background: #faf8f5; }
small { display: block; font-weight: normal; color: #655f57; margin-top: 5px; }
.crud-actions { flex-wrap: nowrap; }
.crud-status { margin-bottom: 16px; }
</style>
