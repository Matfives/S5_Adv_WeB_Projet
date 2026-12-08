<template>
  <div class="page">
    <Navbar />
    <main class="content">
      <p class="subtitle">AUTHENTICATION</p>
      <h2>{{ mode === 'login' ? 'Sign in' : 'Create an account' }}</h2>

      <div class="mode-switch">
        <button
          type="button"
          :class="['mode-btn', { active: mode === 'login' }]"
          @click="switchMode('login')"
        >
          Sign in
        </button>
        <button
          type="button"
          :class="['mode-btn', { active: mode === 'register' }]"
          @click="switchMode('register')"
        >
          Register
        </button>
      </div>

      <div class="form-card">
        <!-- CONNEXION PAR E-MAIL -->
        <form v-if="mode === 'login'" @submit.prevent="handleLogin">
          <h3>Sign in with email</h3>

          <div class="form-field">
            <label for="login-email">Email</label>
            <input
              id="login-email"
              v-model.trim="loginForm.email"
              type="email"
              required
              placeholder="name@example.com"
              autocomplete="email"
            />
          </div>

          <div class="form-field">
            <label for="login-password">Password</label>
            <input
              id="login-password"
              v-model="loginForm.password"
              type="password"
              required
              placeholder="••••••••"
              autocomplete="current-password"
            />
          </div>

          <p v-if="error" class="error-message" role="alert">{{ error }}</p>

          <button type="submit" class="submit-btn" :disabled="loading">
            {{ loading ? 'Signing in...' : 'Sign in' }}
          </button>
        </form>

        <!-- CRÉATION DE COMPTE -->
        <form v-else @submit.prevent="handleRegister">
          <h3>Create an account</h3>

          <div class="form-field">
            <label for="reg-name">Full name</label>
            <input
              id="reg-name"
              v-model.trim="registerForm.user_name"
              type="text"
              required
              placeholder="Jean Dupont"
              autocomplete="name"
            />
          </div>

          <div class="form-field">
            <label for="reg-role">Role</label>
            <select id="reg-role" v-model="registerForm.role">
              <option value="customer">Customer</option>
              <option value="administrator">Administrator</option>
            </select>
          </div>

          <div class="form-field">
            <label for="reg-email">Email</label>
            <input
              id="reg-email"
              v-model.trim="registerForm.email"
              type="email"
              required
              placeholder="name@example.com"
              autocomplete="email"
            />
          </div>

          <div class="form-field">
            <label for="reg-password">Password (min. 6 characters)</label>
            <input
              id="reg-password"
              v-model="registerForm.password"
              type="password"
              required
              minlength="6"
              placeholder="••••••••"
              autocomplete="new-password"
            />
          </div>

          <div class="form-field">
            <label for="reg-phone">Phone (optional)</label>
            <input
              id="reg-phone"
              v-model.trim="registerForm.user_phone"
              type="tel"
              placeholder="0601020304"
              autocomplete="tel"
            />
          </div>

          <div class="form-row">
            <div class="form-field">
              <label for="reg-birthdate">Birthdate (optional)</label>
              <input
                id="reg-birthdate"
                v-model="registerForm.user_birthdate"
                type="date"
              />
            </div>

            <div class="form-field">
              <label for="reg-city">City (optional)</label>
              <input
                id="reg-city"
                v-model.trim="registerForm.user_city"
                type="text"
                placeholder="Paris"
                autocomplete="address-level2"
              />
            </div>
          </div>

          <p v-if="error" class="error-message" role="alert">{{ error }}</p>

          <button type="submit" class="submit-btn" :disabled="loading">
            {{ loading ? 'Creating account...' : 'Create account' }}
          </button>
        </form>
      </div>
    </main>
  </div>
</template>

<script>
import Navbar from '@/components/Navbar.vue'
import { authState, login, register } from '@/services/auth'

export default {
  name: 'LoginView',
  components: { Navbar },
  data() {
    return {
      mode: 'login', // 'login' | 'register'
      loading: false,
      error: '',
      loginForm: {
        email: '',
        password: ''
      },
      registerForm: {
        user_name: '',
        role: 'customer',
        email: '',
        password: '',
        user_phone: '',
        user_birthdate: '',
        user_city: ''
      }
    }
  },
  methods: {
    switchMode(nextMode) {
      this.mode = nextMode
      this.error = ''
    },
    redirectByRole() {
      if (authState.role === 'admin') {
        this.$router.push('/admin')
      } else {
        this.$router.push('/profile')
      }
    },
    async handleLogin() {
      this.error = ''
      this.loading = true
      try {
        await login(this.loginForm.email, this.loginForm.password)
        this.redirectByRole()
      } catch (err) {
        this.error = err.message || 'Unable to sign in.'
      } finally {
        this.loading = false
      }
    },
    async handleRegister() {
      this.error = ''
      this.loading = true
      try {
        const payload = {
          user_name: this.registerForm.user_name,
          role: this.registerForm.role,
          email: this.registerForm.email,
          password: this.registerForm.password,
          user_phone: this.registerForm.user_phone || null,
          user_birthdate: this.registerForm.user_birthdate || null,
          user_city: this.registerForm.user_city || null
        }
        await register(payload)
        this.redirectByRole()
      } catch (err) {
        this.error = err.message || 'Unable to create account.'
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.page { min-height: 100vh; background: #f8f5f0; font-family: Arial, sans-serif; color: #292929; }
.content { max-width: 450px; margin: auto; padding: 50px 20px; }
.subtitle { font-size: 11px; letter-spacing: 3px; color: #777; margin-bottom: 5px; }
h2 { font-size: 28px; font-weight: 500; margin-bottom: 20px; }
.mode-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
.mode-btn { padding: 10px; border: 1px solid #ddd; background: #fff; color: #555; border-radius: 4px; font-size: 13px; font-weight: 500; cursor: pointer; }
.mode-btn.active { background: #292929; color: #fff; border-color: #292929; }
.form-card { background: white; padding: 35px; border-radius: 6px; border: 1px solid #eae5de; }
h3 { font-size: 18px; font-weight: 500; margin-bottom: 18px; }
.form-field { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
.form-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.form-field label { font-size: 13px; font-weight: 500; color: #555; }
.form-field input,
.form-field select { width: 100%; padding: 11px 12px; border: 1px solid #ddd; border-radius: 4px; font-family: inherit; font-size: 14px; background: white; color: #292929; box-sizing: border-box; }
.form-field input:focus,
.form-field select:focus { outline: 2px solid #292929; outline-offset: 2px; }
.submit-btn { width: 100%; padding: 12px; background: #292929; color: white; border: none; border-radius: 4px; font-size: 14px; cursor: pointer; margin-top: 8px; }
.submit-btn:hover:not(:disabled) { background: #444; }
.submit-btn:disabled { opacity: 0.6; cursor: not-allowed; }
.error-message { color: #a53333; font-size: 13px; margin-top: 8px; margin-bottom: 4px; }
</style>