import express from 'express';
import {
  getGuardDashboard,
  verifyPass,
  requestEntryPermission,
  confirmEntry,
  verifyExitPass,
  confirmSignOut,
  getVisitorsInside,
  logWalkInVisitor,
  getGuardVisitorHistory,
  getGuardProfile,
} from '../controllers/guardController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(protect, authorize('GUARD', 'ADMIN'));

/**
 * @swagger
 * tags:
 *   - name: Security Guard
 *     description: Gate verification, entry approval requests, walk-ins, and exit sign-out
 */

/**
 * @swagger
 * /api/guard/dashboard:
 *   get:
 *     summary: Get Security Guard 6 KPI overview cards
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Guard dashboard KPIs retrieved
 */
router.get('/dashboard', getGuardDashboard);

/**
 * @swagger
 * /api/guard/profile:
 *   get:
 *     summary: Get logged-in Security Officer profile and shift details
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Officer profile retrieved
 */
router.get('/profile', getGuardProfile);

/**
 * @swagger
 * /api/guard/verify-pass:
 *   post:
 *     summary: Verify visitor entry QR token or 6-character passCode
 *     tags: [Security Guard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               qrToken:
 *                 type: string
 *               passCode:
 *                 type: string
 *     responses:
 *       200:
 *         description: Visitor pass verified
 */
router.post('/verify-pass', verifyPass);

/**
 * @swagger
 * /api/guard/request-permission/{passId}:
 *   post:
 *     summary: Send arrival approval notification to host resident
 *     tags: [Security Guard]
 *     parameters:
 *       - in: path
 *         name: passId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Approval request sent to resident
 */
router.post('/request-permission/:passId', requestEntryPermission);

/**
 * @swagger
 * /api/guard/confirm-entry:
 *   post:
 *     summary: Confirm approved visitor entry and log IN timestamp
 *     tags: [Security Guard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [passId]
 *             properties:
 *               passId:
 *                 type: string
 *               gateName:
 *                 type: string
 *     responses:
 *       200:
 *         description: Visitor entry confirmed
 */
router.post('/confirm-entry', confirmEntry);

/**
 * @swagger
 * /api/guard/verify-exit:
 *   post:
 *     summary: Verify one-time exit QR token or exitPassCode
 *     tags: [Security Guard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               exitQrToken:
 *                 type: string
 *               exitPassCode:
 *                 type: string
 *     responses:
 *       200:
 *         description: Exit verification pending
 */
router.post('/verify-exit', verifyExitPass);

/**
 * @swagger
 * /api/guard/confirm-signout:
 *   post:
 *     summary: Sign out visitor, log OUT timestamp, and invalidate exit token
 *     tags: [Security Guard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [passId]
 *             properties:
 *               passId:
 *                 type: string
 *               gateName:
 *                 type: string
 *     responses:
 *       200:
 *         description: Visitor signed out
 */
router.post('/confirm-signout', confirmSignOut);
router.post('/confirm-signout/:passId', confirmSignOut);

/**
 * @swagger
 * /api/guard/visitors-inside:
 *   get:
 *     summary: List all visitors currently inside the estate with durationMinutes
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Active visitors inside retrieved
 */
router.get('/visitors-inside', getVisitorsInside);

/**
 * @swagger
 * /api/guard/walk-ins:
 *   post:
 *     summary: Log an unscheduled walk-in visitor at the gate
 *     tags: [Security Guard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [visitorName, visitorPhone, purpose, houseNumber]
 *             properties:
 *               visitorName:
 *                 type: string
 *               visitorPhone:
 *                 type: string
 *               purpose:
 *                 type: string
 *               houseNumber:
 *                 type: string
 *               additionalInfo:
 *                 type: string
 *     responses:
 *       201:
 *         description: Walk-in visitor logged
 */
router.post('/walk-ins', logWalkInVisitor);

/**
 * @swagger
 * /api/guard/visitor-history:
 *   get:
 *     summary: Search and filter gate visitor history
 *     tags: [Security Guard]
 *     parameters:
 *       - in: query
 *         name: name
 *         schema:
 *           type: string
 *       - in: query
 *         name: phone
 *         schema:
 *           type: string
 *       - in: query
 *         name: house
 *         schema:
 *           type: string
 *       - in: query
 *         name: status
 *         schema:
 *           type: string
 *       - in: query
 *         name: date
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Visitor history retrieved
 */
router.get('/visitor-history', getGuardVisitorHistory);

export default router;

