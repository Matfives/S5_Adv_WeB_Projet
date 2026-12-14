# Matking client

Vue 3, Vue Router and Vue CLI. See the [Windows installation guide](../README.md) for MySQL, provisioning and the API.

Run from `webapp_clientside` using PowerShell.

```powershell
npm.cmd ci
npm.cmd run serve -- --host localhost --port 8081
```

Open [localhost:8081](http://localhost:8081/). The API defaults to `http://localhost:9000`. Override `VUE_APP_API_URL` in `.env.local` before startup or build if needed. Use the origin only and keep credentials out of client configuration. Restart the dev server after changing variables.

`src/router` controls navigation, `src/views` contains the pages and `src/services` handles Fetch, session state, analytics and the per-tab checkout draft. The API enforces access. Use localhost or HTTPS for the browser's UUID generator.

Run `npm.cmd run lint -- --no-fix` and `npm.cmd run build`. The build writes `dist/`. A static host must route Vue history URLs back to `index.html`. See the [demo](../docs/DEMO.md) for a role-by-role walkthrough.
