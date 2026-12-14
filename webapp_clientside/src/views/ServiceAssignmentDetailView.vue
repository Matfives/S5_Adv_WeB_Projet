<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">SERVICE ASSIGNMENTS</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">Assignment details</h1>
        <router-link to="/admin/serve" class="crud-button crud-button-secondary">Back to assignments</router-link>
      </div>
      <p v-if="loading" class="crud-note" role="status">Loading assignment…</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <div v-else-if="row" class="crud-panel">
        <dl class="crud-datasheet">
          <dt>Staff member</dt><dd>{{ row.staffName }}</dd>
          <dt>Staff role</dt><dd>{{ row.staffRole }}</dd>
          <dt>Staff restaurant</dt><dd>{{ row.restaurantName || 'No restaurant' }}</dd>
          <dt>Customer</dt><dd>{{ row.customerName }}</dd>
        </dl>
        <router-link :to="{ name: 'ServiceAssignmentEdit', params: $route.params }" class="crud-button">Edit assignment</router-link>
      </div>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { assignmentPath, serveRequest } from '@/services/serve'

export default {
  name: 'ServiceAssignmentDetailView',
  components: { Navbar },
  data() {
    return { row: null, loading: true, error: '' }
  },
  watch: {
    '$route.path': {
      immediate: true,
      async handler(path) {
        this.loading = true
        this.error = ''
        try {
          const row = await serveRequest(assignmentPath(this.$route.params))
          if (path === this.$route.path) this.row = row
        } catch (error) {
          if (path === this.$route.path) this.error = error.message
        } finally {
          if (path === this.$route.path) this.loading = false
        }
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
.crud-datasheet { margin-bottom: 20px; }
</style>
