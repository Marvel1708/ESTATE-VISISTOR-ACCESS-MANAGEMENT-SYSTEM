import { Router } from 'express';
import * as residentController from '../controllers/residentController.js';
import { getMyNotifications, markNotificationRead } from '../controllers/notificationController.js';
import { protect, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.use(protect, requireRole('RESIDENT'));

/**
 * @swagger
 * tags:
 *   - name: Resident
 *     description: Resident dashboard, visitor pass generation, exit passes, reminders, walk-in approvals, and house blocklist
 */

/**
 * @swagger
 * /api/residents/dashboard:
 *   get:
 *     summary: Get Resident dashboard counts and recent passes
 *     tags: [Resident]
 *     responses:
 *       200:
 *         description: Resident dashboard data returned
 */
router.get('/dashboard', residentController.getDashboard);

/**
 * @swagger
 * /api/residents/passes:
 *   get:
 *     summary: List all visitor passes created by the logged-in Resident
 *     tags: [Resident]
 *     responses:
 *       200:
 *         description: Visitor passes list returned
 *   post:
 *     summary: Generate a new visitor pass (QR token + 6-character passCode)
 *     tags: [Resident]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [visitorName, visitorPhone, purpose]
 *             properties:
 *               visitorName:
 *                 type: string
 *               visitorPhone:
 *                 type: string
 *               purpose:
 *                 type: string
 *               additionalInfo:
 *                 type: string
 *               expectedAt:
 *                 type: string
 *                 format: date-time
 *               validFrom:
 *                 type: string
 *                 format: date-time
 *               validTo:
 *                 type: string
 *                 format: date-time
 *     responses:
 *       201:
 *         description: Visitor pass created
 */
router.get('/passes', residentController.listPasses);
router.post('/passes', residentController.createPass);

/**
 * @swagger
 * /api/residents/passes/{id}:
 *   get:
 *     summary: Get a single visitor pass and entry/exit logs
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor pass details returned
 *   patch:
 *     summary: Update validity window (validFrom / validTo) on an active pass
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pass window updated
 */
router.get('/passes/:id', residentController.getPass);
router.patch('/passes/:id', residentController.updatePassWindow);

/**
 * @swagger
 * /api/residents/passes/{id}/cancel:
 *   patch:
 *     summary: Cancel an unused visitor pass
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Pass cancelled
 */
router.patch('/passes/:id/cancel', residentController.cancelPass);

/**
 * @swagger
 * /api/residents/passes/{id}/request-exit:
 *   post:
 *     summary: Generate an exit pass code for a visitor currently INSIDE
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Exit pass code generated
 */
router.post('/passes/:id/request-exit', residentController.requestExitPass);

/**
 * @swagger
 * /api/residents/passes/{id}/remind:
 *   post:
 *     summary: Set/send a reminder notification for an expected visitor pass
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor reminder notification created
 */
router.post('/passes/:id/remind', residentController.sendPassReminder);

/**
 * @swagger
 * /api/residents/walk-in-requests:
 *   get:
 *     summary: List pending visitor arrival / walk-in approval requests
 *     tags: [Resident]
 *     responses:
 *       200:
 *         description: Pending requests returned
 */
router.get('/walk-in-requests', residentController.listWalkInRequests);

/**
 * @swagger
 * /api/residents/walk-in-requests/{id}/approve:
 *   post:
 *     summary: Approve a pending visitor arrival or walk-in request
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor entry approved
 */
router.post('/walk-in-requests/:id/approve', residentController.approveWalkIn);

/**
 * @swagger
 * /api/residents/walk-in-requests/{id}/reject:
 *   post:
 *     summary: Reject a pending visitor arrival or walk-in request
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor entry declined
 */
router.post('/walk-in-requests/:id/reject', residentController.rejectWalkIn);

/**
 * @swagger
 * /api/residents/notifications:
 *   get:
 *     summary: Get Resident notification inbox and unreadCount
 *     tags: [Resident]
 *     responses:
 *       200:
 *         description: Notifications returned
 */
router.get('/notifications', getMyNotifications);
router.patch('/notifications/:id/read', markNotificationRead);

/**
 * @swagger
 * /api/residents/visitors/block:
 *   get:
 *     summary: List visitors blocked for this Resident's house
 *     tags: [Resident]
 *     responses:
 *       200:
 *         description: House blocklist returned
 *   post:
 *     summary: Block a visitor from visiting this Resident's house
 *     tags: [Resident]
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
 *               reason:
 *                 type: string
 *     responses:
 *       201:
 *         description: Visitor blocked for house
 */
router.get('/visitors/block', residentController.listBlockedVisitors);
router.post('/visitors/block', residentController.blockVisitor);

/**
 * @swagger
 * /api/residents/visitors/block/{id}:
 *   delete:
 *     summary: Remove a visitor from this Resident's house blocklist
 *     tags: [Resident]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor unblocked
 */
router.delete('/visitors/block/:id', residentController.unblockVisitor);

export default router;

