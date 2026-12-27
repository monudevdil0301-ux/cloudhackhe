const express = require('express');
const cors = require('cors');

const healthRouter = require('./routes/health');
const authRouter = require('./routes/auth');
const hostsRouter = require('./routes/hosts');
const vmsRouter = require('./routes/vms');
const billingRouter = require('./routes/billing');
const adminRouter = require('./routes/admin');

function createApp() {
  const app = express();

  const corsOrigin = process.env.CORS_ORIGIN || '*';
  app.use(
    cors({
      origin: corsOrigin === '*' ? true : corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/', (_req, res) => {
    res.json({
      service: 'NimbusLab Mini IaaS API',
      health: '/health',
      docs: 'See README.md for REST API endpoints',
    });
  });

  app.use('/health', healthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/hosts', hostsRouter);
  app.use('/api/vms', vmsRouter);
  app.use('/api/tenants', billingRouter);
  app.use('/api', adminRouter);

  app.use((err, _req, res, _next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

module.exports = { createApp };
