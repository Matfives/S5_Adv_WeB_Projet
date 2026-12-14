<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">MY ACCOUNT</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">My Service Team</h1>
      </div>
      <p v-if="loading" class="crud-note" role="status">Loading your team…</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <p v-else-if="!team.length" class="crud-panel">No staff members are assigned to you yet.</p>
      <ul v-else class="crud-panel">
        <li v-for="member in team" :key="member.staffId">
          <strong>{{ member.staffName }}</strong>
          <span>{{ member.restaurantName || 'No restaurant assigned' }}</span>
        </li>
      </ul>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { serveRequest } from '@/services/serve'

export default {
  name: 'ServersView',
  components: { Navbar },
  data() {
    return { team: [], loading: true, error: '' }
  },
  async mounted() {
    try {
      this.team = await serveRequest('/me')
    } catch (error) {
      this.error = error.message
    } finally {
      this.loading = false
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
<style scoped>
li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; }
li + li { margin-top: 18px; border-top: 1px solid #eee; padding-top: 18px; }
span { color: #655f57; font-size: 14px; }
</style>
