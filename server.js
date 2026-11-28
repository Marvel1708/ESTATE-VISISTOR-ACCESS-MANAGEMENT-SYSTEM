import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import swaggerUi from 'swagger-ui-express';
import { specs } from './src/config/swagger.js';
import prisma from './src/config/db.js';
import authRoutes from './src/routes/authRoutes.js';
import guardRoutes from './src/routes/guardRoutes.js';
import adminRoutes from './src/routes/adminRoutes.js'

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(helmet());
app.use(cors());
app.use(express.json());

// Interactive Swagger UI
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));

// System & Health Routes
app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'Estate Visitor Access Management API is running' });
});

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
});

// Core Modules
app.use('/api/auth', authRoutes);
app.use('/api/guard', guardRoutes);
app.use('/api/admin', adminRoutes);

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Swagger Docs available at http://localhost:${PORT}/api-docs`);
});



