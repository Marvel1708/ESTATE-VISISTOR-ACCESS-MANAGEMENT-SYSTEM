import prisma from '../config/db.js';
import { notifyUser } from './notify.js';

const REMINDER_DELAY_MS = 30 * 1000; // Send 1 reminder after 30 seconds of waiting
const SWEEP_INTERVAL_MS = 15 * 1000; // Check every 15 seconds (lightweight for Render)

export const sweepPendingWalkIns = async () => {
  try {
    const now = new Date();
    const pendingPasses = await prisma.visitorPass.findMany({
      where: { status: 'PENDING' },
      include: {
        resident: { select: { id: true, fullName: true, phoneNumber: true } },
        house: { select: { houseNumber: true } },
      },
    });

    for (const pass of pendingPasses) {
      // 1. Auto-expire if validTo window has passed without resident response
      if (pass.validTo <= now) {
        const claimed = await prisma.visitorPass.updateMany({
          where: { id: pass.id, status: 'PENDING', validTo: { lte: now } },
          data: { status: 'EXPIRED' },
        });

        if (claimed.count > 0) {
          await prisma.notification.updateMany({
            where: { passId: pass.id, actionStatus: 'PENDING' },
            data: { actionStatus: 'EXPIRED', isRead: true },
          });

          await prisma.auditLog.create({
            data: {
              estateId: pass.estateId,
              actorId: pass.residentId,
              action: 'WALKIN_TIMED_OUT',
              details: `Walk-in request for ${pass.visitorName} expired without resident response.`,
            },
          });
        }
        continue;
      }

      // 2. Send a single automatic reminder after 30 seconds
      const waitedMs = now.getTime() - new Date(pass.createdAt).getTime();
      if (waitedMs < REMINDER_DELAY_MS) continue;

      const alreadyReminded = await prisma.notification.findFirst({
        where: {
          type: 'WALKIN_REMINDER',
          userId: pass.residentId,
          passId: pass.id,
        },
        select: { id: true },
      });

      if (alreadyReminded) continue;

      await notifyUser({
        userId: pass.residentId,
        estateId: pass.estateId,
        phoneNumber: pass.resident.phoneNumber,
        title: 'Walk-In Awaiting Your Response',
        message: `${pass.visitorName} is still at the gate for ${pass.house.houseNumber} waiting for your approval.`,
        type: 'WALKIN_REMINDER',
        passId: pass.id,
        requiresAction: true,
      });
    }
  } catch (error) {
    console.error('Walk-in reminder sweep failed:', error.message);
  }
};

export const startWalkInScheduler = (intervalMs = SWEEP_INTERVAL_MS) => {
  const timer = setInterval(() => {
    sweepPendingWalkIns();
  }, intervalMs);

  
  return () => clearInterval(timer);
};
