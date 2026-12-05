import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import swaggerUi from 'swagger-ui-express';
import { specs } from './src/config/swagger.js';
import prisma from './src/config/db.js';
import authRoutes from './src/routes/authRoutes.js';
import superAdminRoutes from './src/routes/superAdminRoutes.js';
import guardRoutes from './src/routes/guardRoutes.js';
import adminRoutes from './src/routes/adminRoutes.js';
import residentRoutes from './src/routes/residentRoutes.js';
import notificationRoutes from './src/routes/notificationRoutes.js';
import { startWalkInScheduler } from './src/utils/walkInScheduler.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(cors());
app.use(express.json());

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(specs));

app.get('/', (_req, res) => {
  res.json({ status: 'ok', message: 'Multi-Estate Visitor Access Management SaaS API is running' });
});

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/super-admin', superAdminRoutes);
app.use('/api/guard', guardRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/residents', residentRoutes);
app.use('/api/resident', residentRoutes);
app.use('/api/notifications', notificationRoutes);

app.listen(PORT, '0.0.0.0', () => {
  startWalkInScheduler();
  console.log('Server running on http://localhost:' + PORT);
  console.log('Swagger Docs available at http://localhost:' + PORT + '/api-docs');
});