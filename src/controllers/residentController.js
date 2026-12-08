import crypto from 'crypto';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';
import { signQrToken } from '../utils/jwt.js';
import { getMyNotifications, markNotificationRead } from '../controllers/notificationController.js';
import { notifyUser } from '../utils/notify.js';


const getResidentContext = (req) => {
  const { id, estateId, houseId } = req.user;
  if (!estateId || !houseId) {
    const err = new Error('Resident account is not linked to an active estate and house.');
    err.statusCode = 403;
    throw err;
  }
  return { residentId: id, estateId, houseId };
};

const formatPass = (pass) => ({
  id: pass.id,
  visitorName: pass.visitorName,
  visitorPhone: pass.visitorPhone,
  purpose: pass.purpose,
  additionalInfo: pass.additionalInfo,
  passCode: pass.passCode,
  code: pass.passCode,
  qrToken: pass.qrToken,
  exitPassCode: pass.exitPassCode,
  exitQrToken: pass.exitQrToken,
  status: pass.status,
  isWalkIn: pass.isWalkIn,
  validFrom: pass.validFrom,
  validTo: pass.validTo,
  enteredAt: pass.enteredAt,
  exitedAt: pass.exitedAt,
  createdAt: pass.createdAt,
});

export const getDashboard = async (req, res) => {
  try {
    const { residentId, estateId, houseId } = getResidentContext(req);
    const now = new Date();

    const [
      activePasses,
      insideNow,
      completedVisits,
      pendingWalkIns,
      unreadNotifications,
      recentPasses,
      recentWalkIns,
      house,
      estate,
    ] = await Promise.all([
      prisma.visitorPass.count({
        where: { estateId, residentId, status: 'ACTIVE', validTo: { gte: now } },
      }),
      prisma.visitorPass.count({
        where: { estateId, residentId, status: { in: ['INSIDE', 'EXIT_REQUESTED'] } },
      }),
      prisma.visitorPass.count({
        where: { estateId, residentId, status: 'EXITED' },
      }),
      prisma.visitorPass.count({
        where: { estateId, residentId, status: 'PENDING' },
      }),
      prisma.notification.count({
        where: { estateId, userId: residentId, isRead: false },
      }),
      prisma.visitorPass.findMany({
        where: { estateId, residentId },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.visitorPass.findMany({
        where: { estateId, residentId, status: 'PENDING' },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.house.findUnique({
        where: { id: houseId },
        select: { id: true, houseNumber: true, blockOrStreet: true },
      }),
      prisma.estate.findUnique({
        where: { id: estateId },
        select: { id: true, name: true, estateRules: true, passExpiryHours: true },
      }),
    ]);

    res.json({
      counts: {
        activePasses,
        insideNow,
        completedVisits,
        pendingWalkIns,
        unreadNotifications,
      },
      house,
      estate,
      recentPasses: recentPasses.map(formatPass),
      recentWalkIns: recentWalkIns.map(formatPass),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const listPasses = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const where = { estateId, residentId };
    if (req.query.status) {
      where.status = String(req.query.status).toUpperCase();
    }

    const passes = await prisma.visitorPass.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    res.json({ count: passes.length, passes: passes.map(formatPass) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const getPass = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId },
      include: { accessLogs: { orderBy: { timestamp: 'desc' } } },
    });

    if (!pass) return res.status(404).json({ message: 'Visitor pass not found.' });

    res.json({ pass: formatPass(pass), logs: pass.accessLogs });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const createPass = async (req, res) => {
  try {
    const { residentId, estateId, houseId } = getResidentContext(req);
    const { visitorName, visitorPhone, purpose, additionalInfo, expectedAt, validFrom, validTo } = req.body;

    if (!visitorName || !visitorPhone || !purpose) {
      return res.status(400).json({ message: 'visitorName, visitorPhone, and purpose are required.' });
    }

    const normalizedPhone = normalizePhone(visitorPhone);

    const blocked = await prisma.blockedVisitor.findFirst({
      where: {
        estateId,
        phoneNumber: normalizedPhone,
        OR: [{ scope: 'ESTATE' }, { scope: 'HOUSE', houseId }],
      },
    });
    if (blocked) {
      return res.status(403).json({ message: 'Visitor is blocked: ' + (blocked.reason || 'Security restriction') });
    }

    const estate = await prisma.estate.findUnique({ where: { id: estateId } });
    const defaultHours = estate?.passExpiryHours || 4;

    const baseTime = expectedAt ? new Date(expectedAt) : validFrom ? new Date(validFrom) : new Date();
    const from = validFrom ? new Date(validFrom) : expectedAt ? new Date(baseTime.getTime() - 30 * 60 * 1000) : baseTime;
    const to = validTo ? new Date(validTo) : new Date(baseTime.getTime() + defaultHours * 60 * 60 * 1000);

    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from) {
      return res.status(400).json({ message: 'Invalid pass validity window.' });
    }

    const passCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const created = await prisma.visitorPass.create({
      data: {
        estateId,
        houseId,
        residentId,
        visitorName: String(visitorName).trim(),
        visitorPhone: normalizedPhone,
        purpose: String(purpose).trim(),
        additionalInfo: additionalInfo ? String(additionalInfo).trim() : null,
        passCode,
        qrToken: 'TEMP-' + passCode + '-' + Date.now(),
        validFrom: from,
        validTo: to,
        status: 'ACTIVE',
        estateId: req.user.estateId,
        residentId: req.user.id,
        houseId: req.user.houseId,

      },
    });

    const signedQrToken = signQrToken({
      passId: created.id,
      passCode,
      estateId,
      houseId,
    });

    const pass = await prisma.visitorPass.update({
      where: { id: created.id },
      data: { qrToken: signedQrToken },
    });

    await prisma.auditLog.create({
      data: {
        estateId,
        actorId: residentId,
        action: 'PASS_CREATED',
        details: 'Created visitor pass ' + passCode + ' for ' + pass.visitorName,
      },
    });

    res.status(201).json({
      message: 'Visitor pass created successfully.',
      pass: formatPass(pass),
      shareText: `Visitor Code: ${passCode} | Valid until ${to.toLocaleString()}`,
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const updatePassWindow = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const { validFrom, validTo } = req.body;

    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId },
    });
    if (!pass) return res.status(404).json({ message: 'Visitor pass not found.' });
    if (!['ACTIVE', 'PENDING', 'APPROVED'].includes(pass.status)) {
      return res.status(400).json({ message: 'Cannot modify pass with status ' + pass.status + '.' });
    }

    const newFrom = validFrom ? new Date(validFrom) : pass.validFrom;
    const newTo = validTo ? new Date(validTo) : pass.validTo;
    if (Number.isNaN(newFrom.getTime()) || Number.isNaN(newTo.getTime()) || newTo <= newFrom) {
      return res.status(400).json({ message: 'validTo must be after validFrom.' });
    }

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { validFrom: newFrom, validTo: newTo },
    });

    res.json({ message: 'Pass validity window updated.', pass: formatPass(updated) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const cancelPass = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId },
    });
    if (!pass) return res.status(404).json({ message: 'Visitor pass not found.' });
    if (['INSIDE', 'EXITED', 'CANCELLED'].includes(pass.status)) {
      return res.status(400).json({ message: 'Cannot cancel pass with status ' + pass.status + '.' });
    }

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { status: 'CANCELLED' },
    });

    await prisma.auditLog.create({
      data: {
        estateId,
        actorId: residentId,
        action: 'PASS_CANCELLED',
        details: 'Cancelled visitor pass ' + pass.passCode,
      },
    });

    res.json({ message: 'Visitor pass cancelled.', pass: formatPass(updated) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const requestExitPass = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId },
    });
    if (!pass || pass.status !== 'INSIDE') {
      return res.status(400).json({ message: 'Visitor must be INSIDE to generate an exit pass.' });
    }

    const exitPassCode = 'EXT-' + crypto.randomBytes(2).toString('hex').toUpperCase();
    const exitQrToken = 'EXIT-' + pass.id + '-' + Date.now();

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { status: 'EXIT_REQUESTED', exitPassCode, exitQrToken, exitRequestedAt: new Date() },
    });

    res.json({
      message: 'Exit pass generated. Share exitPassCode with your visitor for gate sign-out.',
      exitPassCode,
      exitQrToken,
      pass: formatPass(updated),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const listWalkInRequests = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const requests = await prisma.visitorPass.findMany({
      where: { estateId, residentId, status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ count: requests.length, requests: requests.map(formatPass) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const approveWalkIn = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId, status: 'PENDING' },
    });
    if (!pass) return res.status(404).json({ message: 'Pending visitor request not found.' });

    const [updated] = await prisma.$transaction([
      prisma.visitorPass.update({
        where: { id: pass.id },
        data: { status: 'APPROVED' },
      }),
      prisma.notification.updateMany({
        where: { passId: pass.id, userId: residentId, actionStatus: 'PENDING' },
        data: { actionStatus: 'APPROVED', isRead: true },
      }),
    ]);

    res.json({ message: 'Visitor entry approved.', pass: formatPass(updated) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const rejectWalkIn = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId, status: 'PENDING' },
    });
    if (!pass) return res.status(404).json({ message: 'Pending visitor request not found.' });

    const [updated] = await prisma.$transaction([
      prisma.visitorPass.update({
        where: { id: pass.id },
        data: { status: 'REJECTED' },
      }),
      prisma.notification.updateMany({
        where: { passId: pass.id, userId: residentId, actionStatus: 'PENDING' },
        data: { actionStatus: 'REJECTED', isRead: true },
      }),
    ]);

    res.json({ message: 'Visitor entry declined.', pass: formatPass(updated) });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const listBlockedVisitors = async (req, res) => {
  try {
    const { estateId, houseId } = getResidentContext(req);
    const blocked = await prisma.blockedVisitor.findMany({
      where: { estateId, scope: 'HOUSE', houseId },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ count: blocked.length, blockedVisitors: blocked });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const blockVisitor = async (req, res) => {
  try {
    const { residentId, estateId, houseId } = getResidentContext(req);
    const { fullName, phoneNumber, reason } = req.body;
    if (!fullName || !phoneNumber) {
      return res.status(400).json({ message: 'fullName and phoneNumber are required.' });
    }

    const normalizedPhone = normalizePhone(phoneNumber);
    const entry = await prisma.blockedVisitor.create({
      data: {
        estateId,
        houseId,
        scope: 'HOUSE',
        fullName: String(fullName).trim(),
        phoneNumber: normalizedPhone,
        reason: reason ? String(reason).trim() : 'Blocked by resident',
      },
    });

    await prisma.auditLog.create({
      data: {
        estateId,
        actorId: residentId,
        action: 'VISITOR_BLOCKED_HOUSE',
        details: 'Resident blocked ' + entry.fullName + ' (' + normalizedPhone + ')',
      },
    });

    res.status(201).json({ message: 'Visitor added to your house blocklist.', blockedVisitor: entry });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const unblockVisitor = async (req, res) => {
  try {
    const { estateId, houseId } = getResidentContext(req);
    const existing = await prisma.blockedVisitor.findFirst({
      where: { id: req.params.id, estateId, scope: 'HOUSE', houseId },
    });
    if (!existing) return res.status(404).json({ message: 'Blocked visitor entry not found.' });

    await prisma.blockedVisitor.delete({ where: { id: existing.id } });
    res.json({ message: 'Visitor removed from your house blocklist.' });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};

export const sendPassReminder = async (req, res) => {
  try {
    const { residentId, estateId } = getResidentContext(req);
    const { reminderTime, note } = req.body || {};

    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.id, estateId, residentId },
    });
    if (!pass) return res.status(404).json({ message: 'Visitor pass not found.' });

    const timeLabel = reminderTime
      ? new Date(reminderTime).toLocaleString()
      : new Date(pass.validFrom).toLocaleString();

    const messageText =
      `Reminder: ${pass.visitorName} (Code: ${pass.passCode}) is scheduled for ${timeLabel}.` +
      (note ? ` Note: ${note}` : '');

    const notification = await notifyUser({
      userId: residentId,
      estateId,
      phoneNumber: req.user.phoneNumber,
      title: 'Visitor Pass Reminder',
      message: messageText,
      type: 'PASS_REMINDER',
      passId: pass.id,
      requiresAction: false,
    });

    res.json({
      message: 'Visitor reminder set and notification sent.',
      notification,
      pass: formatPass(pass),
    });
  } catch (error) {
    res.status(error.statusCode || 500).json({ message: error.message });
  }
};
