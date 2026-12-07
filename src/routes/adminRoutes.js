import express from 'express';
import {
  getAdminDashboard,
  getAllUsers,
  createResidentAccount,
  createGuardAccount,
  updateUserAccount,
  assignResidentHouse,
  toggleUserStatus,
  adminResetUserPassword,
  deleteUser,
  getAllHouses,
  createHouse,
  updateHouse,
  getAllVisitors,
  adminCancelPass,
  getVisitHistory,
  exportVisitHistoryCsv,
  getAnalyticsReport,
  getEstateBlockedVisitors,
  blockVisitorEstateWide,
  unblockEstateVisitor,
  getAuditLogs,
  getEstateSettings,
  updateEstateSettings,
  getInsideVisitors,
} from '../controllers/adminController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorize('ADMIN'));

/**
 * @swagger
 * tags:
 *   - name: Estate Admin
 *     description: 8-card KPIs, house management, officer shifts, account controls, and reports
 */

/**
 * @swagger
 * /api/admin/dashboard:
 *   get:
 *     summary: Get Estate Admin 8 KPI overview cards
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Admin dashboard retrieved
 */
router.get('/dashboard', getAdminDashboard);

/**
 * @swagger
 * /api/admin/users:
 *   get:
 *     summary: List and search Residents and Security Officers
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: query
 *         name: role
 *         schema:
 *           type: string
 *           enum: [RESIDENT, GUARD, ADMIN]
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Users retrieved
 */
router.get('/users', getAllUsers);

/**
 * @swagger
 * /api/admin/residents:
 *   post:
 *     summary: Create Resident account and link to house
 *     tags: [Estate Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fullName, phoneNumber]
 *             properties:
 *               fullName:
 *                 type: string
 *               phoneNumber:
 *                 type: string
 *               houseNumber:
 *                 type: string
 *               email:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       201:
 *         description: Resident created
 */
router.post('/residents', createResidentAccount);

/**
 * @swagger
 * /api/admin/guards:
 *   post:
 *     summary: Create Security Officer account with staffId and dutyShift
 *     tags: [Estate Admin]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fullName, phoneNumber]
 *             properties:
 *               fullName:
 *                 type: string
 *               phoneNumber:
 *                 type: string
 *               username:
 *                 type: string
 *               staffId:
 *                 type: string
 *               dutyShift:
 *                 type: string
 *               assignedGate:
 *                 type: string
 *               password:
 *                 type: string
 *     responses:
 *       201:
 *         description: Security Officer created
 */
router.post('/guards', createGuardAccount);

/**
 * @swagger
 * /api/admin/users/{userId}:
 *   patch:
 *     summary: Edit user details, staffId, dutyShift, or assignedGate
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User updated
 *   delete:
 *     summary: Delete a user account
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: User deleted
 */
router.patch('/users/:userId', updateUserAccount);
router.delete('/users/:userId', deleteUser);

/**
 * @swagger
 * /api/admin/users/{userId}/house:
 *   patch:
 *     summary: Assign or link Resident to a house
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: House assigned
 * /api/admin/users/{userId}/status:
 *   patch:
 *     summary: Activate or deactivate an account
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Status updated
 * /api/admin/users/{userId}/reset-password:
 *   post:
 *     summary: Reset user password and optionally force change on login
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Password reset
 */
router.patch('/users/:userId/house', assignResidentHouse);
router.patch('/users/:userId/status', toggleUserStatus);
router.post('/users/:userId/reset-password', adminResetUserPassword);

/**
 * @swagger
 * /api/admin/houses:
 *   get:
 *     summary: List all houses with OCCUPIED/VACANT status and residents
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Houses listed
 *   post:
 *     summary: Register a new house or apartment
 *     tags: [Estate Admin]
 *     responses:
 *       201:
 *         description: House created
 * /api/admin/houses/{houseId}:
 *   patch:
 *     summary: Update house details
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: houseId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: House updated
 */
router.get('/houses', getAllHouses);
router.post('/houses', createHouse);
router.patch('/houses/:houseId', updateHouse);

/**
 * @swagger
 * /api/admin/visitors:
 *   get:
 *     summary: Search and filter overall estate visitor register
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Visitor register retrieved
 * /api/admin/passes/{id}/cancel:
 *   patch:
 *     summary: Force-cancel any visitor pass
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pass cancelled
 * /api/admin/visit-history:
 *   get:
 *     summary: Get entry and exit access logs
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Access logs retrieved
 * /api/admin/visit-history/export:
 *   get:
 *     summary: Export visit logs as CSV
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: CSV downloaded
 * /api/admin/reports:
 *   get:
 *     summary: Generate Daily, Weekly, or Monthly analytics reports
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: query
 *         name: period
 *         schema:
 *           type: string
 *           enum: [daily, weekly, monthly]
 *     responses:
 *       200:
 *         description: Report generated
 * /api/admin/audit-logs:
 *   get:
 *     summary: View complete system and officer audit trail
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Audit logs retrieved
 */
router.get('/visitors', getAllVisitors);
router.patch('/passes/:id/cancel', adminCancelPass);
router.get('/visit-history', getVisitHistory);
router.get('/visit-history/export', exportVisitHistoryCsv);
router.get('/reports', getAnalyticsReport);
router.get('/audit-logs', getAuditLogs);

/**
 * @swagger
 * /api/admin/blocked-visitors:
 *   get:
 *     summary: List estate-wide blocked visitors
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Blocked visitors listed
 *   post:
 *     summary: Block a visitor estate-wide
 *     tags: [Estate Admin]
 *     responses:
 *       201:
 *         description: Visitor blocked
 * /api/admin/blocked-visitors/{id}:
 *   delete:
 *     summary: Unblock an estate-wide visitor
 *     tags: [Estate Admin]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor unblocked
 * /api/admin/settings:
 *   get:
 *     summary: View estate settings and policies
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Settings retrieved
 *   put:
 *     summary: Update estate settings, pass expiry, and gate approval rules
 *     tags: [Estate Admin]
 *     responses:
 *       200:
 *         description: Settings updated
 */
router.get('/blocked-visitors', getEstateBlockedVisitors);
router.post('/blocked-visitors', blockVisitorEstateWide);
router.delete('/blocked-visitors/:id', unblockEstateVisitor);
router.get('/settings', getEstateSettings);
router.put('/settings', updateEstateSettings);



/**
 * @swagger
 * /api/admin/inside-visitors:
 *   get:
 *     summary: Get all visitors currently inside the estate (Admin)
 *     tags: [Admin]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of visitors currently inside the estate
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden (Admin role required)
 */
router.get('/inside-visitors', getInsideVisitors);

export default router;

