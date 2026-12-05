import prisma from "../config/db.js";
import { emitToUser } from "../config/socket.js";
import { shouldSendReminder } from "./walkInTiming.js";

const SWEEP_INTERVAL_MS = 2000;

/**
 * Marks expired walk-in requests as TIMED_OUT and sends the single 30s reminder.
 * A Prisma updateMany claim keeps this safe alongside a resident's late decision.
 */
export async function sweepWalkIns(io, now = new Date()) {
  const pending = await prisma.walkInRequest.findMany({
    where: { status: "PENDING" },
    select: {
      id: true,
      estateId: true,
      residentId: true,
      guardId: true,
      visitorName: true,
      requestedAt: true,
      expiresAt: true,
    },
  });

  for (const request of pending) {
    if (request.expiresAt <= now) {
      const claimed = await prisma.walkInRequest.updateMany({
        where: { id: request.id, status: "PENDING", expiresAt: { lte: now } },
        data: {
          status: "TIMED_OUT",
          decidedAt: now,
          decisionNote: "Resident did not respond before expiry.",
        },
      });

      if (claimed.count > 0) {
        await prisma.auditLog.create({
          data: {
            estateId: request.estateId,
            actorId: request.residentId,
            action: "WALKIN_TIMED_OUT",
            targetType: "WalkInRequest",
            targetId: request.id,
          },
        });

        emitToUser(io, request.guardId, "walkin:decision", {
          requestId: request.id,
          status: "TIMED_OUT",
          visitorName: request.visitorName,
        });
      }

      continue;
    }

    if (!shouldSendReminder(request.requestedAt, now)) continue;

    const alreadyReminded = await prisma.notification.findFirst({
      where: {
        type: "WALKIN_REMINDER",
        userId: request.residentId,
        data: { path: ["requestId"], equals: request.id },
      },
      select: { id: true },
    });

    if (alreadyReminded) continue;

    await prisma.notification.create({
      data: {
        estateId: request.estateId,
        userId: request.residentId,
        type: "WALKIN_REMINDER",
        title: "Walk-in awaiting your response",
        body: `${request.visitorName} is at the gate and is waiting for your approval.`,
        data: {
          requestId: request.id,
          visitorName: request.visitorName,
          expiresAt: request.expiresAt.toISOString(),
        },
      },
    });

    emitToUser(io, request.residentId, "walkin:reminder", {
      requestId: request.id,
      visitorName: request.visitorName,
      expiresAt: request.expiresAt.toISOString(),
    });
  }
}

export function startWalkInScheduler(io, intervalMs = SWEEP_INTERVAL_MS) {
  const timer = setInterval(() => {
    sweepWalkIns(io).catch((error) => {
      console.error("Walk-in sweep failed:", error);
    });
  }, intervalMs);

  timer.unref?.();

  return () => clearInterval(timer);
}
