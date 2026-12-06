
import express from 'express';
import cors from 'cors';
import { createRequire } from 'node:module';
import dotenv from 'dotenv';

import healthRoutes from './modules/health/health.routes.js';
import customerRoutes from './modules/customers/customers.routes.js';
import coreRoutes from './modules/core/core.routes.js';
import { errorHandler } from './middleware/errorHandler.js';

const require = createRequire(import.meta.url);

const helmet = require('helmet') as typeof import('helmet').default;

dotenv.config({ path: '../../.env' });

const app = express();

app.use(helmet());

const allowedOrigins = (
  process.env.WEB_ORIGIN || 'http://localhost:5173'
)
  .split(',')
  .map(origin => origin.trim());

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/', (_req, res) => {
  res.json({
    success: true,
    name: 'FinCore API',
    version: '1.0.0',
    mode: 'SIMULATION',
    docs: '/api/v1/health'
  });
});

app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1', coreRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

app.use(errorHandler);

const port = Number(process.env.PORT || process.env.API_PORT || 5000);

app.listen(port, () => {
  console.log(`FinCore API running on port ${port}`);
});

export default app;
