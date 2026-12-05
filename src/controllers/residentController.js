import { randomUUID } from "node:crypto";
import prisma from "../config/db.js";
import { env } from "../config/env.js";
import { emitToUser } from "../config/socket.js";
import { ApiError, asyncHandler } from "../utils/errors.js";
import { classifyBlocks, relevantBlockWhere } from "../utils/blocks.js";
import { generatePassCode } from "../utils/code.js";
import { isValidNigerianPhone, normalizePhone } from "../utils/phone.js";
import { signQrPayload } from "../utils/qr.js";
import { computeWindow } from "../utils/time.js";

function residentContext(req) {
  const { id, estateId, houseId } = req.user;

  if (!estateId) {
    throw new ApiError(403, "NO_ESTATE", "Resident is not linked to an estate.");
  }

  if (!houseId) {
    throw new ApiError(403, "NO_HOUSE", "Resident is not linked to a house.");
  }

  return { residentId: id, estateId, houseId };
}

function passShape(pass, { includeQr = false } = {}) {
  return {
    id: pass.id,
    visitorName: pass.visitorName,
    visitorPhone: pass.visitorPhone,
    purpose: pass.purpose,
    visitDateTime: pass.visitDateTime,
    validFrom: pass.validFrom,
    validTo: pass.validTo,
    code: pass.code,
    status: pass.status,
    usedAt: pass.usedAt,
    cancelledAt: pass.cancelledAt,
    createdAt: pass.createdAt,
    ...(includeQr ? { qrToken: pass.qrToken, kid: pass.kid } : {}),
  };
}

function requestedInteger(value, fallback, max) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.min(Math.floor(parsed), max) : fallback;
}

async function createUniqueCode() {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = generatePassCode();
    const existing = await prisma.visitorPass.findUnique({ where: { code } });
    if (!existing) return code;
  }

  throw new ApiError(500, "CODE_GENERATION_FAILED", "Could not generate a unique pass code.");
}

export const getDashboard = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);
  const now = new Date();

  const [
    activePasses,
    insideNow,
    completedVisits,
    pendingWalkIns,
    unreadNotifications,
    recentPasses,
    recentWalkIns,
    notifications,
    settings,
  ] = await Promise.all([
    prisma.visitorPass.count({
      where: { estateId, residentId, status: "ACTIVE", validTo: { gte: now } },
    }),
    prisma.visitorPass.count({ where: { estateId, residentId, status: "INSIDE" } }),
    prisma.visitorPass.count({ where: { estateId, residentId, status: "EXITED" } }),
    prisma.walkInRequest.count({
      where: { estateId, residentId, status: "PENDING", expiresAt: { gt: now } },
    }),
    prisma.notification.count({ where: { userId: residentId, readAt: null } }),
    prisma.visitorPass.findMany({
      where: { estateId, residentId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.walkInRequest.findMany({
      where: { estateId, residentId, status: "PENDING" },
      orderBy: { requestedAt: "desc" },
      take: 5,
      include: {
        house: { select: { label: true } },
        guard: { select: { fullName: true } },
      },
    }),
    prisma.notification.findMany({
      where: { userId: residentId },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.estateSetting.findUnique({
      where: { estateId },
      select: {
        estateName: true,
        estateRules: true,
        notificationsEnabled: true,
        walkInTimeoutSeconds: true,
        walkInReminderSeconds: true,
      },
    }),
  ]);

  res.json({
    success: true,
    data: {
      counts: {
        activePasses,
        insideNow,
        completedVisits,
        pendingWalkIns,
        unreadNotifications,
      },
      recentPasses: recentPasses.map((pass) => passShape(pass)),
      recentWalkIns,
      notifications,
      estate: settings,
      serverTime: now.toISOString(),
    },
  });
});

export const listPasses = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);
  const take = requestedInteger(req.query.limit, 20, 50);
  const rawOffset = Number(req.query.offset);
  const skip = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

  const where = { estateId, residentId };
  if (req.query.status) where.status = String(req.query.status).toUpperCase();

  const passes = await prisma.visitorPass.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take,
    skip,
  });

  res.json({
    success: true,
    data: passes.map((pass) => passShape(pass)),
  });
});

export const getPass = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);

  const pass = await prisma.visitorPass.findFirst({
    where: { id: req.params.id, estateId, residentId },
    include: {
      accessLogs: { orderBy: { timestamp: "desc" } },
    },
  });

  if (!pass) throw new ApiError(404, "NOT_FOUND", "Pass not found.");

  res.json({
    success: true,
    data: { ...passShape(pass, { includeQr: true }), logs: pass.accessLogs },
  });
});

export const createPass = asyncHandler(async (req, res) => {
  const { residentId, estateId, houseId } = residentContext(req);
  const { visitorName, visitorPhone, purpose, expectedAt, validFrom, validTo } = req.body;

  if (!visitorName || !visitorPhone || !purpose) {
    throw new ApiError(400, "VALIDATION_ERROR", "visitorName, visitorPhone and purpose are required.");
  }

  const normalizedPhone = normalizePhone(visitorPhone);

  if (!isValidNigerianPhone(normalizedPhone)) {
    throw new ApiError(400, "VALIDATION_ERROR", "visitorPhone must be a valid Nigerian number.");
  }

  const { expected, from, to } = computeWindow(expectedAt || validFrom, validFrom, validTo);

  const blocks = await prisma.blockedVisitor.findMany({
    where: relevantBlockWhere({
      estateId,
      houseId,
      normalizedPhone,
      visitorName,
    }),
  });

  const { phoneBlock, nameOnlyMatch } = classifyBlocks(blocks, normalizedPhone);

  if (phoneBlock) {
    throw new ApiError(403, "BLOCKED", "This visitor is on the blocked list.");
  }

  let visitor = await prisma.visitor.findUnique({
    where: { estateId_normalizedPhone: { estateId, normalizedPhone } },
  });

  if (!visitor) {
    visitor = await prisma.visitor.create({
      data: {
        estateId,
        fullName: String(visitorName).trim(),
        phoneNumber: normalizedPhone,
        normalizedPhone,
      },
    });
  }

  const passId = randomUUID();
  const code = await createUniqueCode();
  const qrToken = signQrPayload({ passId, code, estateId, validFrom: from, validTo: to });

  const pass = await prisma.visitorPass.create({
    data: {
      id: passId,
      estateId,
      houseId,
      residentId,
      visitorId: visitor.id,
      visitorName: String(visitorName).trim(),
      visitorPhone: normalizedPhone,
      purpose: String(purpose).trim(),
      visitDateTime: expected,
      validFrom: from,
      validTo: to,
      code,
      passCode: code,
      qrToken,
      kid: env.qrKid,
      status: "ACTIVE",
    },
  });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: "PASS_CREATED",
      targetType: "VisitorPass",
      targetId: pass.id,
      metadata: {
        visitorPhone: normalizedPhone,
        code,
        validFrom: from.toISOString(),
        validTo: to.toISOString(),
      },
    },
  });

  res.status(201).json({
    success: true,
    data: {
      pass: passShape(pass, { includeQr: true }),
      share: {
        code,
        qrToken,
        text: `EstateGate visitor code: ${code}. Valid ${from.toISOString()} to ${to.toISOString()}. Share this QR: ${qrToken}`,
      },
      ...(nameOnlyMatch
        ? { warning: { code: "POSSIBLE_NAME_MATCH", name: nameOnlyMatch.fullName } }
        : {}),
    },
  });
});

export const updatePassWindow = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);

  const pass = await prisma.visitorPass.findFirst({
    where: { id: req.params.id, estateId, residentId },
  });

  if (!pass) throw new ApiError(404, "NOT_FOUND", "Pass not found.");

  if (pass.status !== "ACTIVE" || pass.usedAt) {
    throw new ApiError(409, "PASS_ALREADY_USED", "A used pass window cannot be edited.");
  }

  const { expectedAt, validFrom, validTo } = req.body;
  const { expected, from, to } = computeWindow(
    expectedAt || pass.visitDateTime,
    validFrom || pass.validFrom,
    validTo || pass.validTo,
  );

  const claimed = await prisma.visitorPass.updateMany({
    where: {
      id: pass.id,
      estateId,
      residentId,
      status: "ACTIVE",
      usedAt: null,
    },
    data: {
      visitDateTime: expected,
      validFrom: from,
      validTo: to,
      qrToken: signQrPayload({
        passId: pass.id,
        code: pass.code,
        estateId,
        validFrom: from,
        validTo: to,
      }),
    },
  });

  if (claimed.count === 0) {
    throw new ApiError(409, "PASS_ALREADY_USED", "A used pass window cannot be edited.");
  }

  const updated = await prisma.visitorPass.findUnique({ where: { id: pass.id } });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: "PASS_WINDOW_UPDATED",
      targetType: "VisitorPass",
      targetId: pass.id,
      metadata: { validFrom: from.toISOString(), validTo: to.toISOString() },
    },
  });

  res.json({ success: true, data: passShape(updated, { includeQr: true }) });
});

export const cancelPass = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);

  const pass = await prisma.visitorPass.findFirst({
    where: { id: req.params.id, estateId, residentId },
  });

  if (!pass) throw new ApiError(404, "NOT_FOUND", "Pass not found.");

  if (pass.status === "CANCELLED") {
    throw new ApiError(409, "ALREADY_CANCELLED", "Pass is already cancelled.");
  }

  if (pass.status !== "ACTIVE" || pass.usedAt) {
    throw new ApiError(409, "PASS_ALREADY_USED", "A used pass cannot be cancelled; the guard logs the exit.");
  }

  const claimed = await prisma.visitorPass.updateMany({
    where: {
      id: pass.id,
      estateId,
      residentId,
      status: "ACTIVE",
      usedAt: null,
    },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      cancelReason: req.body?.reason || "Cancelled by resident",
    },
  });

  if (claimed.count === 0) {
    throw new ApiError(409, "PASS_ALREADY_USED", "A used pass cannot be cancelled; the guard logs the exit.");
  }

  const updated = await prisma.visitorPass.findUnique({ where: { id: pass.id } });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: "PASS_CANCELLED",
      targetType: "VisitorPass",
      targetId: pass.id,
    },
  });

  emitToUser(req.app.get("io"), residentId, "pass:cancelled", {
    passId: pass.id,
    status: "CANCELLED",
  });

  res.json({ success: true, data: passShape(updated) });
});

export const listWalkInRequests = asyncHandler(async (req, res) => {
  const { residentId, estateId } = residentContext(req);
  const take = requestedInteger(req.query.limit, 20, 50);

  const where = { estateId, residentId };
  if (req.query.status) where.status = String(req.query.status).toUpperCase();

  const requests = await prisma.walkInRequest.findMany({
    where,
    orderBy: { requestedAt: "desc" },
    take,
    include: {
      house: { select: { label: true } },
      guard: { select: { fullName: true } },
    },
  });

  res.json({ success: true, data: requests });
});

async function decideWalkIn(req, res, decision) {
  const { residentId, estateId } = residentContext(req);
  const now = new Date();

  const request = await prisma.walkInRequest.findFirst({
    where: { id: req.params.id, estateId, residentId },
  });

  if (!request) throw new ApiError(404, "NOT_FOUND", "Walk-in request not found.");

  if (request.status !== "PENDING") {
    throw new ApiError(409, `REQUEST_${request.status}`, `Request is already ${request.status}.`);
  }

  const approved = decision === "approve";
  const claimed = await prisma.walkInRequest.updateMany({
    where: {
      id: request.id,
      estateId,
      residentId,
      status: "PENDING",
      expiresAt: { gt: now },
    },
    data: {
      status: approved ? "APPROVED" : "REJECTED",
      decidedAt: now,
      decisionNote: req.body?.note,
    },
  });

  if (claimed.count === 0) {
    const fresh = await prisma.walkInRequest.findUnique({ where: { id: request.id } });

    if (fresh?.status === "PENDING" && fresh.expiresAt <= now) {
      await prisma.walkInRequest.updateMany({
        where: { id: fresh.id, status: "PENDING" },
        data: {
          status: "TIMED_OUT",
          decidedAt: now,
          decisionNote: "Resident did not respond before expiry.",
        },
      });

      await prisma.auditLog.create({
        data: {
          estateId,
          actorId: residentId,
          action: "WALKIN_TIMED_OUT",
          targetType: "WalkInRequest",
          targetId: fresh.id,
        },
      });

      throw new ApiError(409, "TIMED_OUT", "Walk-in request has expired. The guard must call the house.");
    }

    throw new ApiError(409, `REQUEST_${fresh?.status || "UNKNOWN"}`, "Request is no longer pending.");
  }

  const updated = await prisma.walkInRequest.findUnique({ where: { id: request.id } });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: approved ? "WALKIN_APPROVED" : "WALKIN_REJECTED",
      targetType: "WalkInRequest",
      targetId: request.id,
      metadata: { guardId: request.guardId },
    },
  });

  await prisma.notification.create({
    data: {
      estateId,
      userId: request.guardId,
      type: approved ? "WALKIN_APPROVED" : "WALKIN_REJECTED",
      title: approved ? "Walk-in approved" : "Walk-in rejected",
      body: `${request.visitorName} was ${approved ? "approved" : "rejected"} by the resident.`,
      data: { requestId: request.id, residentId },
    },
  });

  emitToUser(req.app.get("io"), request.guardId, "walkin:decision", {
    requestId: request.id,
    status: updated.status,
    visitorName: request.visitorName,
  });

  res.json({ success: true, data: updated });
}

export const approveWalkIn = asyncHandler((req, res) => decideWalkIn(req, res, "approve"));
export const rejectWalkIn = asyncHandler((req, res) => decideWalkIn(req, res, "reject"));

export const listNotifications = asyncHandler(async (req, res) => {
  const { residentId } = residentContext(req);
  const take = requestedInteger(req.query.limit, 20, 50);

  const notifications = await prisma.notification.findMany({
    where: { userId: residentId },
    orderBy: { createdAt: "desc" },
    take,
  });

  res.json({ success: true, data: notifications });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  const { residentId } = residentContext(req);

  const notification = await prisma.notification.findFirst({
    where: { id: req.params.id, userId: residentId },
  });

  if (!notification) throw new ApiError(404, "NOT_FOUND", "Notification not found.");

  const updated = await prisma.notification.update({
    where: { id: notification.id },
    data: { readAt: notification.readAt || new Date() },
  });

  res.json({ success: true, data: updated });
});

export const blockVisitor = asyncHandler(async (req, res) => {
  const { residentId, estateId, houseId } = residentContext(req);
  const { fullName, phoneNumber, reason } = req.body;

  if (!fullName || !phoneNumber) {
    throw new ApiError(400, "VALIDATION_ERROR", "fullName and phoneNumber are required.");
  }

  const normalizedPhone = normalizePhone(phoneNumber);

  if (!isValidNigerianPhone(normalizedPhone)) {
    throw new ApiError(400, "VALIDATION_ERROR", "phoneNumber must be a valid Nigerian number.");
  }

  const scopeKey = `${estateId}:${houseId}:${normalizedPhone}`;
  const existing = await prisma.blockedVisitor.findUnique({ where: { scopeKey } });

  if (existing) throw new ApiError(409, "ALREADY_BLOCKED", "Visitor is already blocked for this house.");

  const block = await prisma.blockedVisitor.create({
    data: {
      estateId,
      houseId,
      fullName: String(fullName).trim(),
      phoneNumber: normalizedPhone,
      normalizedPhone,
      scopeKey,
      reason: reason ? String(reason).trim() : "Blocked by resident",
      blockedById: residentId,
    },
  });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: "BLOCK_CREATED",
      targetType: "BlockedVisitor",
      targetId: block.id,
      metadata: { scope: "HOUSE", houseId, normalizedPhone },
    },
  });

  res.status(201).json({ success: true, data: block });
});

export const unblockVisitor = asyncHandler(async (req, res) => {
  const { residentId, estateId, houseId } = residentContext(req);

  const block = await prisma.blockedVisitor.findFirst({
    where: { id: req.params.id, estateId, houseId },
  });

  if (!block) throw new ApiError(404, "NOT_FOUND", "House block not found.");

  await prisma.blockedVisitor.delete({ where: { id: block.id } });

  await prisma.auditLog.create({
    data: {
      estateId,
      actorId: residentId,
      action: "BLOCK_REMOVED",
      targetType: "BlockedVisitor",
      targetId: block.id,
    },
  });

  res.json({ success: true, data: { id: block.id } });
});
