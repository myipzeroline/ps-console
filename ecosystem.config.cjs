// PM2: two back-office processes on one server, running `next start` from this checkout. Run after `npm run build`.
// Port 5001 so the member site (../pussymobi, PM2 name "pussymobi", port 3000) can run on the same host. Listens on
// this machine only: with TRUST_PROXY=1 a caller reaching the port directly could claim any address.
// Both processes run the scheduler timer; MariaDB named locks (`pussymobi-admin:scheduler`, `pussymobi-admin:game`)
// let one work at a time.
module.exports = {
  apps: [
    {
      name: "pussymobi-admin",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 5001 -H 127.0.0.1",
      instances: 2,
      exec_mode: "cluster",
      max_memory_restart: "1G",
      env: { NODE_ENV: "production", TRUST_PROXY: "1" },
      // Variables from .env.production.local in this folder are loaded by Next.js at start.
    },
  ],
};
