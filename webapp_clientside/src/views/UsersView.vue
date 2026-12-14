<template>
  <div class="page">
    <Navbar />
    <main class="content">
      <p class="subtitle">USER DIRECTORY</p>
      <div class="crud-toolbar">
        <h2>Users</h2>
        <router-link :to="{ name: 'UserNew' }" class="crud-button">Add new user</router-link>
      </div>

      <p v-if="loading" class="crud-note" role="status">Loading users...</p>
      <p v-else-if="error" class="crud-status" role="alert">{{ error }}</p>
      <template v-else>
        <div class="filters">
          <div class="filter-field search-field">
            <label for="user-search">Search users</label>
            <input
              id="user-search"
              v-model="searchQuery"
              type="search"
              placeholder="Search by name, email or city"
            />
          </div>
          <div class="filter-field">
            <label for="user-type">User type</label>
            <select id="user-type" v-model="selectedType">
              <option value="">All types</option>
              <option v-for="type in userTypes" :key="type" :value="type">
                {{ type }}
              </option>
            </select>
          </div>
        </div>

        <p class="user-count" role="status">
          {{ filteredUsers.length }} matching user{{ filteredUsers.length === 1 ? '' : 's' }}
          of {{ users.length }}
        </p>

        <div class="table-wrapper" role="region" aria-label="Users table" tabindex="0">
          <table class="users-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Type</th>
                <th scope="col">Phone</th>
                <th scope="col">Birthdate</th>
                <th scope="col">City</th>
                <th scope="col">Restaurant</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in filteredUsers" :key="user.user_id">
                <td>{{ user.user_id }}</td>
                <td>{{ user.user_name }}</td>
                <td>{{ user.user_email || 'No login' }}</td>
                <td>{{ user.user_type }}</td>
                <td>{{ user.user_phone }}</td>
                <td>{{ user.user_birthdate }}</td>
                <td>{{ user.user_city }}</td>
                <td>{{ user.rest_name || 'No restaurant' }}</td>
                <td>
                  <div class="crud-actions">
                    <router-link :to="{ name: 'UserDetail', params: { id: user.user_id } }" class="crud-button crud-button-secondary">Show</router-link>
                    <router-link :to="{ name: 'UserEdit', params: { id: user.user_id } }" class="crud-button crud-button-secondary">Edit</router-link>
                    <button type="button" class="crud-button crud-button-secondary" @click="removeUser(user)">Delete</button>
                  </div>
                </td>
              </tr>
              <tr v-if="filteredUsers.length === 0">
                <td colspan="9" class="empty-state">No users match your search and type filter.</td>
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
import { authState, restoreSession } from '@/services/auth'
import { apiGet, apiSend } from '@/services/api'

export default {
  name: 'UsersView',
  components: { Navbar },
  data() {
    return {
      users: [],
      loading: true,
      error: '',
      searchQuery: '',
      selectedType: ''
    }
  },
  computed: {
    userTypes() {
      return [...new Set(this.users.map(user => user.user_type))].sort()
    },
    filteredUsers() {
      const search = this.searchQuery.trim().toLowerCase()

      return this.users.filter(user => {
        const matchesSearch = (user.user_name || '').toLowerCase().includes(search) ||
          (user.user_email || '').toLowerCase().includes(search) ||
          (user.user_city || '').toLowerCase().includes(search)
        const matchesType = this.selectedType === '' || user.user_type === this.selectedType

        return matchesSearch && matchesType
      })
    }
  },
  async mounted() {
    try {
      this.users = (await apiGet('/users')) || []
    } catch {
      this.error = 'Unable to load users. Check that the backend is running.'
    } finally {
      this.loading = false
    }
  },
  methods: {
    async removeUser(user) {
      if (!window.confirm(`Delete "${user.user_name}"?`)) return
      try {
        await apiSend('DELETE', `/users/${user.user_id}`)
        if (authState.currentUser?.user_id === user.user_id) {
          await restoreSession(true)
          return this.$router.replace({ name: 'Login' })
        }
        this.users = this.users.filter(u => u.user_id !== user.user_id)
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
.filters { display: flex; flex-wrap: wrap; gap: 20px; margin-bottom: 15px; }
.filter-field { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 180px; }
.search-field { flex: 2; }
.filter-field label { font-size: 13px; color: #555; }
.filter-field input, .filter-field select { width: 100%; box-sizing: border-box; padding: 12px; border: 1px solid #ddd; border-radius: 4px; background: white; color: #292929; font-family: inherit; font-size: 14px; }
.filter-field input:focus, .filter-field select:focus { outline: 2px solid #292929; outline-offset: 2px; }
.user-count { font-size: 13px; color: #777; margin-bottom: 15px; }
.table-wrapper { width: 100%; overflow-x: auto; border: 1px solid #eae5de; border-radius: 6px; background: white; }
.users-table { width: 100%; min-width: 1050px; border-collapse: collapse; font-size: 14px; }
.users-table th, .users-table td { padding: 12px 15px; text-align: left; border-bottom: 1px solid #eee; white-space: nowrap; }
.users-table th { background: #f4f0eb; font-weight: 500; color: #444; }
.users-table tbody tr:last-child td { border-bottom: none; }
.users-table tbody tr:hover { background: #faf8f5; }
.users-table .empty-state { text-align: center; color: #777; padding: 25px 15px; }
.users-table .crud-actions { flex-wrap: nowrap; }

@media (max-width: 600px) {
  .filters { flex-direction: column; }
  .filter-field { min-width: 0; }
}
</style>
