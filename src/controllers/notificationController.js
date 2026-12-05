import prisma from '../config/db.js';

export const getMyNotifications = async (req, res) => {
  try {
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: req.user.id, estateId: req.user.estateId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      prisma.notification.count({
        where: { userId: req.user.id, estateId: req.user.estateId, isRead: false },
      }),
    ]);

    const formatted = notifications.map((n) => ({
      ...n,
      canRespond: n.actionStatus === 'PENDING' && Boolean(n.passId),
    }));

    res.json({ unreadCount, count: formatted.length, notifications: formatted });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const respondToNotification = async (req, res) => {
  try {
    const decision = req.body.decision?.toUpperCase();
    if (!['APPROVE', 'DECLINE'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be APPROVE or DECLINE.' });
    }

    const notification = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user.id, estateId: req.user.estateId },
    });
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    if (!notification.passId || notification.actionStatus !== 'PENDING') {
      return res.status(400).json({ message: 'This notification has already been responded to or requires no action.' });
    }

    const newStatus = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';

    const [updatedNotification, updatedPass] = await prisma.$transaction([
      prisma.notification.update({
        where: { id: notification.id },
        data: { actionStatus: newStatus, isRead: true },
      }),
      prisma.visitorPass.update({
        where: { id: notification.passId },
        data: { status: newStatus },
      }),
    ]);

    res.json({
      message: decision === 'APPROVE' ? 'Visitor entry confirmed!' : 'Visitor entry declined.',
      notification: updatedNotification,
      pass: updatedPass,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const markNotificationRead = async (req, res) => {
  try {
    const existing = await prisma.notification.findFirst({
      where: { id: req.params.id, userId: req.user.id },
    });
    if (!existing) return res.status(404).json({ message: 'Notification not found.' });

    const updated = await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: true },
    });

    res.json({ message: 'Notification marked as read.', notification: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const markAllNotificationsRead = async (req, res) => {
  try {
    await prisma.notification.updateMany({
      where: { userId: req.user.id, estateId: req.user.estateId, isRead: false },
      data: { isRead: true },
    });

    res.json({ message: 'All notifications marked as read.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Meta WhatsApp Webhook verification (GET) & Interactive Button tap handler (POST)
export const verifyWhatsAppWebhook = (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === (process.env.WHATSAPP_VERIFY_TOKEN || 'estate_whatsapp_verify_2026')) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
};

export const handleWhatsAppWebhook = async (req, res) => {
  try {
    const entry = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    const buttonReplyId = entry?.interactive?.button_reply?.id;

    if (buttonReplyId && (buttonReplyId.startsWith('APPROVE_') || buttonReplyId.startsWith('DECLINE_'))) {
      const [action, passId] = buttonReplyId.split('_');
      const newStatus = action === 'APPROVE' ? 'APPROVED' : 'REJECTED';

      await prisma.$transaction([
        prisma.visitorPass.updateMany({
          where: { id: passId, status: 'PENDING' },
          data: { status: newStatus },
        }),
        prisma.notification.updateMany({
          where: { passId, actionStatus: 'PENDING' },
          data: { actionStatus: newStatus, isRead: true },
        }),
      ]);
    }

    res.sendStatus(200);
  } catch (error) {
    console.error('WhatsApp webhook error:', error.message);
    res.sendStatus(200);
  }
};
