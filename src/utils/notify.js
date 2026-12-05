import 'dotenv/config';
import prisma from '../config/db.js';

export const sendWhatsAppMessage = async (phoneNumber, text, interactivePassId = null) => {
  try {
    const token = process.env.WHATSAPP_TOKEN;
    const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    if (!token || !phoneNumberId || !phoneNumber) return;

    const to = phoneNumber.replace(/\D/g, '');

    const payload = interactivePassId
      ? {
          messaging_product: 'whatsapp',
          to,
          type: 'interactive',
          interactive: {
            type: 'button',
            body: { text },
            action: {
              buttons: [
                { type: 'reply', reply: { id: `APPROVE_${interactivePassId}`, title: 'Confirm Entry' } },
                { type: 'reply', reply: { id: `DECLINE_${interactivePassId}`, title: 'Decline Entry' } },
              ],
            },
          },
        }
      : {
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: text },
        };

    const response = await fetch(
      `https://facebook.com{phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );

    if (!response.ok) {
      const errData = await response.json();
      console.error('Meta WhatsApp API warning:', errData?.error?.message || response.statusText);
    }
  } catch (err) {
    console.error('WhatsApp delivery skipped/failed:', err.message);
  }
};

export const notifyUser = async ({
  userId,
  estateId,
  phoneNumber,
  title,
  message,
  type = 'VISITOR_ALERT',
  passId = null,
  requiresAction = false,
  sendWhatsApp = true,
}) => {
  const notification = await prisma.notification.create({
    data: {
      userId,
      estateId,
      title,
      message,
      type,
      passId,
      actionStatus: requiresAction ? 'PENDING' : 'NONE',
    },
  });

  if (sendWhatsApp && phoneNumber) {
    await sendWhatsAppMessage(
      phoneNumber,
      `*${title}*\n${message}`,
      requiresAction && passId ? passId : null
    );
  }

  return notification;
};
