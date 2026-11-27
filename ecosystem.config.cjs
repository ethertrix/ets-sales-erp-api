module.exports = {
  apps: [
    {
      name: 'ets-sales-erp-api',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        API_PORT: 4000,
      },
    },
  ],
};
