import express from 'express';
import {
  registerResident,
  registerAdmin,
  login,
  sendOtp,
  verifyOtp,
  resetPassword,
  changePassword,
} from '../controllers/authController.js';
import {
  validateRegister,
  validateLogin,
  validateResetPassword,
  validateChangePassword,
} from '../middleware/validation.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

/**
 * @swagger
 * tags:
 *   - name: System
 *     description: Server and database health checks
 *   - name: Authentication
 *     description: Registration, login, OTP, and password management
 *   - name: Security Guard
 *     description: Gate entry/exit verification, resident permission requests, and walk-in logging
 */

/**
 * @swagger
 * /:
 *   get:
 *     summary: Check if Express server is running
 *     tags: [System]
 *     security: []
 *     responses:
 *       200:
 *         description: Server is running
 * /health:
 *   get:
 *     summary: Check PostgreSQL database connection
 *     tags: [System]
 *     security: []
 *     responses:
 *       200:
 *         description: Database connected
 */

/**
 * @swagger
 * /api/auth/register/resident:
 *   post:
 *     summary: Register a new Resident
 *     tags: [Authentication]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fullName, phoneNumber, houseNumber, password]
 *             properties:
 *               fullName:
 *                 type: string
 *                 example: Chidinma Eze
 *               phoneNumber:
 *                 type: string
 *                 example: "08066666666"
 *               houseNumber:
 *                 type: string
 *                 example: House 14
 *               password:
 *                 type: string
 *                 example: password123
 *     responses:
 *       201:
 *         description: Resident registered
 */
router.post('/register/resident', validateRegister, registerResident);

/**
 * @swagger
 * /api/auth/register/admin:
 *   post:
 *     summary: Register a new Estate Admin
 *     tags: [Authentication]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [fullName, phoneNumber, password, adminCode]
 *             properties:
 *               fullName:
 *                 type: string
 *                 example: Admin Tunde
 *               phoneNumber:
 *                 type: string
 *                 example: "08077777777"
 *               password:
 *                 type: string
 *                 example: password123
 *               adminCode:
 *                 type: string
 *                 example: ESTATE_ADMIN_2026
 *     responses:
 *       201:
 *         description: Admin registered
 */
router.post('/register/admin', validateRegister, registerAdmin);

/**
 * @swagger
 * /api/auth/login:
 *   post:
 *     summary: Login using phone number or security officer username
 *     tags: [Authentication]
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [phoneNumber, password]
 *             properties:
 *               phoneNumber:
 *                 type: string
 *                 example: "08066666666"
 *               password:
 *                 type: string
 *                 example: password123
 *     responses:
 *       200:
 *         description: Login successful
 */
router.post('/login', validateLogin, login);

/**
 * @swagger
 * /api/auth/otp/send:
 *   post:
 *     summary: Send 6-digit password reset OTP
 *     tags: [Authentication]
 *     security: []
 *     responses:
 *       200:
 *         description: OTP sent
 * /api/auth/otp/verify:
 *   post:
 *     summary: Verify 6-digit OTP code
 *     tags: [Authentication]
 *     security: []
 *     responses:
 *       200:
 *         description: OTP verified
 * /api/auth/reset-password:
 *   post:
 *     summary: Reset password using OTP
 *     tags: [Authentication]
 *     security: []
 *     responses:
 *       200:
 *         description: Password reset successful
 * /api/auth/change-password:
 *   patch:
 *     summary: Change password for logged-in user
 *     tags: [Authentication]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Password changed
 */
router.post('/otp/send', sendOtp);
router.post('/otp/verify', verifyOtp);
router.post('/reset-password', validateResetPassword, resetPassword);
router.patch('/change-password', protect, validateChangePassword, changePassword);

/**
 * @swagger
 * /api/guard/dashboard:
 *   get:
 *     summary: Get Security Guard 6 KPI cards
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Guard dashboard retrieved
 * /api/guard/profile:
 *   get:
 *     summary: View Security Officer profile, staffId, gate, and shift
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Officer profile retrieved
 * /api/guard/verify-pass:
 *   post:
 *     summary: Verify entry QR token or passCode (with duplicate-entry check)
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Pass verified
 * /api/guard/request-permission/{passId}:
 *   post:
 *     summary: Trigger resident arrival approval notification at gate
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Permission requested
 * /api/guard/confirm-entry:
 *   post:
 *     summary: Confirm entry after resident approval (status becomes INSIDE)
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Entry confirmed
 * /api/guard/verify-exit:
 *   post:
 *     summary: Verify one-time Exit QR token or exitPassCode at gate
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Exit verification pending
 * /api/guard/confirm-signout:
 *   post:
 *     summary: Confirm visitor sign-out and invalidate exit token
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Visitor signed out
 * /api/guard/visitors-inside:
 *   get:
 *     summary: List visitors currently inside with duration
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: Visitors inside listed
 * /api/guard/walk-ins:
 *   post:
 *     summary: Log uninvited walk-in visitor
 *     tags: [Security Guard]
 *     responses:
 *       201:
 *         description: Walk-in logged
 * /api/guard/visitor-history:
 *   get:
 *     summary: Search visitor records by name, phone, house, or date
 *     tags: [Security Guard]
 *     responses:
 *       200:
 *         description: History retrieved
 */

export default router;


