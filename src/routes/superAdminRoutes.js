import express from 'express';
import {
  getPlatformDashboard,
  getAllEstates,
  createEstate,
  toggleEstateStatus,
} from '../controllers/superAdminController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorize('SUPER_ADMIN'));

/**
 * @swagger
 * tags:
 *   - name: Super Admin
 *     description: Platform owner endpoints for creating and managing estates
 */

/**
 * @swagger
 * /api/super-admin/dashboard:
 *   get:
 *     summary: Get platform-wide KPI overview
 *     tags: [Super Admin]
 *     responses:
 *       200:
 *         description: Platform dashboard returned
 */
router.get('/dashboard', getPlatformDashboard);

/**
 * @swagger
 * /api/super-admin/estates:
 *   get:
 *     summary: List all onboarded estates and their secret estateCodes
 *     tags: [Super Admin]
 *     responses:
 *       200:
 *         description: All estates listed
 *   post:
 *     summary: Create a new estate and generate its secret Admin onboarding code
 *     tags: [Super Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *               address:
 *                 type: string
 *               estateCode:
 *                 type: string
 *     responses:
 *       201:
 *         description: Estate created
 */
router.get('/estates', getAllEstates);
router.post('/estates', createEstate);

/**
 * @swagger
 * /api/super-admin/estates/{estateId}/status:
 *   patch:
 *     summary: Suspend or activate an estate
 *     tags: [Super Admin]
 *     parameters:
 *       - in: path
 *         name: estateId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isActive]
 *             properties:
 *               isActive:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Estate status updated
 */
router.patch('/estates/:estateId/status', toggleEstateStatus);

export default router;
