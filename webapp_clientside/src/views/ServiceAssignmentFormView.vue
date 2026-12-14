<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">SERVICE ASSIGNMENTS</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">{{ editing ? 'Edit assignment' : 'Add assignment' }}</h1>
        <router-link to="/admin/serve" class="crud-button crud-button-secondary">Back to assignments</router-link>
      </div>
      <p v-if="loading" class="crud-note" role="status">Loading staff and customers…</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <p v-else-if="!choices.staff.length || !choices.customers.length" class="crud-panel">
        An assignment needs at least one eligible delivery staff member and one customer.
      </p>
      <form v-else class="crud-panel" @submit.prevent="submit">
        <p v-if="current" class="crud-note">Current assignment — {{ current.staffName }} and {{ current.customerName }}</p>
        <div class="crud-form-grid">
          <div class="crud-field">
            <label for="staff">Staff member</label>
            <select id="staff" v-model="form.staffId" required :disabled="saving">
              <option disabled value="">Select a staff member</option>
              <option v-for="person in choices.staff" :key="person.id" :value="person.id">{{ person.name }} (#{{ person.id }})</option>
            </select>
          </div>
          <div class="crud-field">
            <label for="customer">Customer</label>
            <select id="customer" v-model="form.customerId" required :disabled="saving">
              <option disabled value="">Select a customer</option>
              <option v-for="person in choices.customers" :key="person.id" :value="person.id">{{ person.name }} (#{{ person.id }})</option>
            </select>
          </div>
        </div>
        <div class="crud-actions">
          <button type="submit" class="crud-button" :disabled="saving">{{ saving ? 'Saving…' : 'Save assignment' }}</button>
          <router-link to="/admin/serve" class="crud-button crud-button-secondary">Cancel</router-link>
        </div>
        <p v-if="saveError" class="crud-status" role="alert">{{ saveError }}</p>
      </form>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { assignmentPath, serveRequest } from '@/services/serve'

export default {
  name: 'ServiceAssignmentFormView',
  components: { Navbar },
  data() {
    return {
      current: null, choices: { staff: [], customers: [] }, form: {},
      loading: true, saving: false, error: '', saveError: ''
    }
  },
  computed: {
    editing() { return this.$route.name === 'ServiceAssignmentEdit' }
  },
  watch: {
    '$route.path': { immediate: true, handler: 'load' }
  },
  methods: {
    async load(path) {
      this.loading = true
      this.error = this.saveError = ''
      try {
        const [choices, current] = await Promise.all([
          serveRequest('/options'),
          this.editing ? serveRequest(assignmentPath(this.$route.params)) : null
        ])
        if (path !== this.$route.path) return
        this.choices = choices
        this.current = current
        this.form = {
          staffId: current && choices.staff.some(p => p.id === current.staffId) ? current.staffId : '',
          customerId: current && choices.customers.some(p => p.id === current.customerId) ? current.customerId : ''
        }
      } catch (error) {
        if (path === this.$route.path) this.error = error.message
      } finally {
        if (path === this.$route.path) this.loading = false
      }
    },
    async submit() {
      if (this.saving) return
      this.saving = true
      this.saveError = ''
      try {
        if (this.current) await serveRequest(assignmentPath(this.current), 'PUT', this.form)
        else await serveRequest('', 'POST', this.form)
        this.$router.push({ name: 'ServiceAssignments' })
      } catch (error) {
        this.saveError = error.message
      } finally {
        this.saving = false
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
