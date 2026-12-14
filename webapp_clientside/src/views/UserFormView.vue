<template>
  <div class="crud-page">
    <Navbar />
    <main class="crud-content">
      <p class="crud-subtitle">USER ADMINISTRATION</p>
      <div class="crud-toolbar">
        <h1 class="crud-heading">{{ loadError ? 'User not found' : isEdit ? 'Edit user' : 'Add new user' }}</h1>
        <router-link :to="{ name: 'Users' }" class="crud-button crud-button-secondary">Back to users</router-link>
      </div>

      <p v-if="loading" class="crud-panel" role="status">Loading...</p>
      <p v-else-if="loadError" class="crud-panel" role="alert">{{ loadError }}</p>
      <form v-else class="crud-panel" @submit.prevent="submit">
        <div class="crud-form-grid">
          <div class="crud-field">
            <label for="user-name">Name</label>
            <input id="user-name" v-model="form.user_name" type="text" maxlength="50" required />
          </div>
          <div class="crud-field">
            <label for="user-type">User type</label>
            <select id="user-type" v-model="form.user_type" required>
              <option value="" disabled>Select a user type</option>
              <option v-for="type in userTypes" :key="type" :value="type">{{ type }}</option>
            </select>
          </div>
          <p v-if="staff" class="crud-note crud-field-wide">Delivery staff are listed for assignments and have no login.</p>
          <template v-else>
            <div class="crud-field">
              <label for="user-email">Email</label>
              <input id="user-email" v-model.trim="form.user_email" type="email" maxlength="100" :required="needsLogin || !!form.password" />
            </div>
            <div class="crud-field">
              <label for="user-password">{{ isEdit ? 'New password' : 'Password' }}</label>
              <input id="user-password" v-model="form.password" type="password" minlength="12" autocomplete="new-password"
                     :required="!hasLogin && (needsLogin || !!form.user_email)" />
            </div>
            <p class="crud-note crud-field-wide">
              Use at least 12 characters and at most 72 UTF-8 bytes.
              <span v-if="hasLogin">Leave the password blank to keep it.</span>
              <span v-else-if="!needsLogin">Leave both fields empty to keep this legacy account inactive.</span>
            </p>
          </template>
          <div class="crud-field">
            <label for="user-phone">Phone</label>
            <input id="user-phone" v-model="form.user_phone" type="tel" maxlength="50" />
          </div>
          <div class="crud-field">
            <label for="user-birthdate">Birthdate</label>
            <input id="user-birthdate" v-model="form.user_birthdate" type="date" />
          </div>
          <div class="crud-field">
            <label for="user-city">City</label>
            <input id="user-city" v-model="form.user_city" type="text" maxlength="50" />
          </div>
          <div class="crud-field">
            <label for="user-restaurant">Restaurant</label>
            <select id="user-restaurant" v-model="form.rest_id">
              <option :value="null">No restaurant</option>
              <option v-for="restaurant in restaurants" :key="restaurant.rest_id" :value="restaurant.rest_id">{{ restaurant.rest_name }} (ID {{ restaurant.rest_id }})</option>
            </select>
          </div>
        </div>
        <div class="crud-actions">
          <button type="submit" class="crud-button" :disabled="saving">{{ saving ? 'Saving...' : 'Submit' }}</button>
          <router-link :to="cancelLocation" class="crud-button crud-button-secondary">Cancel</router-link>
        </div>
        <p v-if="error" class="crud-status" role="alert">{{ error }}</p>
      </form>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { authState, restoreSession } from '@/services/auth'
import { apiGet, apiSend } from '@/services/api'

export default {
  name: 'UserFormView',
  components: { Navbar },
  data() {
    return { form: {}, user: null, restaurants: [], loading: true, saving: false, error: '', loadError: '' }
  },
  computed: {
    isEdit() { return this.$route.name === 'UserEdit' },
    userTypes() {
      const roles = ['customer', 'administrator', 'Livreur', 'Delivery driver']
      if (this.user && !roles.includes(this.user.user_type)) roles.push(this.user.user_type)
      return roles
    },
    staff() { return ['livreur', 'delivery driver'].includes((this.form.user_type || '').trim().toLowerCase()) },
    hasLogin() { return !!(this.user && this.user.user_email) },
    needsLogin() {
      return !this.isEdit || this.hasLogin || ['admin', 'administrator'].includes(this.form.user_type) ||
        (this.user && this.user.user_type !== this.form.user_type)
    },
    cancelLocation() {
      return this.user ? { name: 'UserDetail', params: { id: this.user.user_id } } : { name: 'Users' }
    }
  },
  watch: {
    '$route.path': { immediate: true, handler: 'load' }
  },
  methods: {
    async load(path) {
      this.loading = true
      this.error = this.loadError = ''
      try {
        const [user, restaurants] = await Promise.all([
          this.isEdit ? apiGet('/users/' + encodeURIComponent(this.$route.params.id)) : null,
          apiGet('/restaurants')
        ])
        if (path !== this.$route.path) return
        if (this.isEdit && !user) throw new Error('User not found.')
        this.user = user
        this.restaurants = restaurants || []
        this.form = { user_type: 'customer', rest_id: null, ...user, password: '' }
      } catch (error) {
        this.loadError = error.message
      } finally {
        if (path === this.$route.path) this.loading = false
      }
    },
    async submit() {
      if (this.saving) return
      this.saving = true
      this.error = ''
      try {
        const data = { ...this.form }
        if (this.staff) {
          data.user_email = null
          data.password = ''
        }
        if (this.user) await apiSend('PUT', '/users/' + this.user.user_id, data)
        else await apiSend('POST', '/users', data)
        if (this.user && authState.currentUser?.user_id === this.user.user_id) await restoreSession(true)
        this.$router.push({ name: 'Users' })
      } catch (error) {
        this.error = error.message
      } finally {
        this.saving = false
      }
    }
  }
}
</script>

<style scoped src="@/assets/crud.css"></style>
