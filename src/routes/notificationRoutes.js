import express from 'express';
import {
  getMyNotifications,
  respondToNotification,
  markNotificationRead,
  markAllNotificationsRead,
  verifyWhatsAppWebhook,
  handleWhatsAppWebhook,
} from '../controllers/notificationController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public Meta WhatsApp Cloud API Webhook endpoints
router.get('/whatsapp/webhook', verifyWhatsAppWebhook);
router.post('/whatsapp/webhook', handleWhatsAppWebhook);

router.use(protect);

/**
 * @swagger
 * tags:
 *   - name: Notifications
 *     description: In-app Notification Bell with Confirm/Decline visitor approval actions
 */

/**
 * @swagger
 * /api/notifications:
 *   get:
 *     summary: Get user notifications (includes canRespond flag for Confirm/Decline buttons)
 *     tags: [Notifications]
 *     responses:
 *       200:
 *         description: Notifications retrieved
 */
router.get('/', getMyNotifications);

/**
 * @swagger
 * /api/notifications/{id}/respond:
 *   post:
 *     summary: Confirm (APPROVE) or Decline (DECLINE) a visitor arrival/walk-in notification
 *     tags: [Notifications]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [decision]
 *             properties:
 *               decision:
 *                 type: string
 *                 enum: [APPROVE, DECLINE]
 *     responses:
 *       200:
 *         description: Visitor pass approved or declined
 */
router.post('/:id/respond', respondToNotification);

/**
 * @swagger
 * /api/notifications/read-all:
 *   patch:
 *     summary: Mark all notifications as read
 *     tags: [Notifications]
 *     responses:
 *       200:
 *         description: All notifications marked as read
 */
router.patch('/read-all', markAllNotificationsRead);

/**
 * @swagger
 * /api/notifications/{id}/read:
 *   patch:
 *     summary: Mark a single notification as read
 *     tags: [Notifications]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Notification marked as read
 */
router.patch('/:id/read', markNotificationRead);

export default router;
