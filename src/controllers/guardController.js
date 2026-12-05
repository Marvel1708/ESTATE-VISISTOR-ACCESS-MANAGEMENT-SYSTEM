import crypto from 'crypto';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';
import { verifyQrToken } from '../utils/jwt.js';
import { notifyUser } from '../utils/notify.js';

const logAudit = async (req, action, details) => {
  await prisma.auditLog.create({
    data: { actorId: req.user.id, action, details, estateId: req.user.estateId },
  });
};

export const getGuardDashboard = async (req, res) => {
  try {
    const { estateId } = req.user;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      todaysVisitors,
      expectedVisitors,
      awaitingApproval,
      currentlyInside,
      exitRequests,
      completedExits,
    ] = await Promise.all([
      prisma.visitorPass.count({ where: { estateId, createdAt: { gte: startOfToday } } }),
      prisma.visitorPass.count({ where: { estateId, status: 'ACTIVE', validTo: { gte: new Date() } } }),
      prisma.visitorPass.count({ where: { estateId, status: 'PENDING' } }),
      prisma.visitorPass.count({ where: { estateId, status: 'INSIDE' } }),
      prisma.visitorPass.count({ where: { estateId, status: 'EXIT_REQUESTED' } }),
      prisma.visitorPass.count({ where: { estateId, status: 'EXITED', exitedAt: { gte: startOfToday } } }),
    ]);

    res.json({
      todaysVisitors,
      expectedVisitors,
      awaitingApproval,
      currentlyInside,
      exitRequests,
      completedExits,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyPass = async (req, res) => {
  try {
    const { qrToken, passCode } = req.body;
    const { estateId } = req.user;
    let pass = null;

    if (qrToken) {
      const decoded = verifyQrToken(qrToken);
      pass = await prisma.visitorPass.findFirst({
        where: { id: decoded.passId, estateId },
        include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
      });
    } else if (passCode) {
      pass = await prisma.visitorPass.findFirst({
        where: { passCode: passCode.trim().toUpperCase(), estateId },
        include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
      });
    } else {
      return res.status(400).json({ message: 'Provide qrToken or passCode.' });
    }

    if (!pass) {
      return res.status(404).json({ message: 'Invalid visitor token or QR code.' });
    }

    const blocked = await prisma.blockedVisitor.findFirst({
      where: {
        estateId,
        phoneNumber: pass.visitorPhone,
        OR: [{ scope: 'ESTATE' }, { scope: 'HOUSE', houseId: pass.houseId }],
      },
    });
    if (blocked) {
      return res.status(403).json({ message: 'Visitor is blocked: ' + (blocked.reason || 'Security restriction') });
    }

    const alreadyInside = await prisma.visitorPass.findFirst({
      where: { estateId, visitorPhone: pass.visitorPhone, status: { in: ['INSIDE', 'EXIT_REQUESTED'] } },
    });
    if (alreadyInside) {
      return res.status(409).json({ message: 'Duplicate entry blocked: This visitor is already inside the estate.' });
    }

    if (['EXITED', 'CANCELLED', 'REJECTED'].includes(pass.status)) {
      return res.status(400).json({ message: 'Pass cannot be used (Status: ' + pass.status + ').' });
    }

    if (new Date() > pass.validTo) {
      await prisma.visitorPass.update({ where: { id: pass.id }, data: { status: 'EXPIRED' } });
      return res.status(400).json({ message: 'Visitor pass has expired.' });
    }

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { verifiedById: req.user.id },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
    });

    await logAudit(req, 'ENTRY_VERIFIED', 'Verified entry pass ' + pass.passCode + ' for ' + pass.visitorName);

    res.json({
      message: 'Visitor pass verified.',
      pass: updated,
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const requestEntryPermission = async (req, res) => {
  try {
    const pass = await prisma.visitorPass.findFirst({
      where: { id: req.params.passId, estateId: req.user.estateId },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Visitor pass not found.' });
    }

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { status: 'PENDING', verifiedById: req.user.id },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
    });

    const promptText = 'Your visitor, ' + pass.visitorName + ', has arrived at the estate entrance. Do you authorize entry?';

    await notifyUser({
      userId: pass.resident.id,
      estateId: req.user.estateId,
      phoneNumber: pass.resident.phoneNumber,
      title: 'Visitor at Estate Gate',
      message: promptText,
      type: 'VISITOR_ARRIVAL',
      passId: pass.id,
      requiresAction: true,
    });

    await logAudit(req, 'PERMISSION_REQUESTED', 'Requested entry approval from ' + pass.resident.fullName + ' for ' + pass.visitorName);

    res.json({
      message: 'Approval notification sent to ' + pass.resident.fullName + '.',
      notificationPrompt: promptText,
      pass: updated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const confirmEntry = async (req, res) => {
  try {
    const { passId, gateName } = req.body;
    const pass = await prisma.visitorPass.findFirst({
      where: { id: passId, estateId: req.user.estateId },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } } },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Visitor pass not found.' });
    }

    const estate = await prisma.estate.findUnique({ where: { id: req.user.estateId } });
    const requireApproval = estate?.requireResidentApprovalAtGate ?? true;

    if (requireApproval && pass.status !== 'APPROVED') {
      return res.status(403).json({
        message: 'Resident approval required before entry. Current status: ' + pass.status + '.',
      });
    }

    if (!requireApproval && !['APPROVED', 'ACTIVE'].includes(pass.status)) {
      return res.status(400).json({ message: 'Pass cannot be admitted (Status: ' + pass.status + ').' });
    }

    const activeGate = gateName || req.user.assignedGate || 'Main Gate';
    const now = new Date();
    const [updatedPass] = await prisma.$transaction([
      prisma.visitorPass.update({
        where: { id: pass.id },
        data: { status: 'INSIDE', enteredAt: now, admittedById: req.user.id },
      }),
      prisma.accessLog.create({
        data: {
          action: 'IN',
          gateName: activeGate,
          passId: pass.id,
          guardId: req.user.id,
        },
      }),
    ]);

    await notifyUser({
      userId: pass.resident.id,
      estateId: req.user.estateId,
      phoneNumber: pass.resident.phoneNumber,
      title: 'Visitor Entered Estate',
      message: 'Your visitor, ' + pass.visitorName + ', has entered through ' + activeGate + '.',
      type: 'VISITOR_ENTERED',
      passId: pass.id,
      requiresAction: false,
    });

    await logAudit(req, 'ENTRY_CONFIRMED', 'Admitted ' + pass.visitorName + ' (Pass: ' + pass.passCode + ')');

    res.json({
      message: 'Visitor entry confirmed. Status is now INSIDE.',
      pass: updatedPass,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyExitPass = async (req, res) => {
  try {
    const { exitQrToken, exitPassCode } = req.body;
    const query = exitQrToken
      ? { exitQrToken: exitQrToken.trim() }
      : exitPassCode
      ? { exitPassCode: exitPassCode.trim().toUpperCase() }
      : null;

    if (!query) {
      return res.status(400).json({ message: 'Provide exitQrToken or exitPassCode.' });
    }

    const pass = await prisma.visitorPass.findFirst({
      where: { ...query, estateId: req.user.estateId },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
    });

    if (!pass || pass.status !== 'EXIT_REQUESTED') {
      return res.status(400).json({ message: 'Invalid or already used exit token.' });
    }

    const updated = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { exitVerifiedById: req.user.id },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } }, house: true },
    });

    await logAudit(req, 'EXIT_VERIFIED', 'Verified exit token for ' + pass.visitorName);

    res.json({
      message: 'Exit verification pending. Call resident to confirm departure before sign-out.',
      verificationStatus: 'EXIT VERIFICATION PENDING',
      pass: updated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const confirmSignOut = async (req, res) => {
  try {
    const passId = req.body.passId || req.params.passId;
    const { gateName } = req.body;

    const pass = await prisma.visitorPass.findFirst({
      where: { id: passId, estateId: req.user.estateId },
      include: { resident: { select: { id: true, fullName: true, phoneNumber: true } } },
    });

    if (!pass || !['INSIDE', 'EXIT_REQUESTED'].includes(pass.status)) {
      return res.status(400).json({ message: 'Visitor is not currently inside or awaiting exit.' });
    }

    const activeGate = gateName || req.user.assignedGate || 'Main Gate';
    const now = new Date();
    const [updatedPass] = await prisma.$transaction([
      prisma.visitorPass.update({
        where: { id: pass.id },
        data: {
          status: 'EXITED',
          exitedAt: now,
          exitedById: req.user.id,
          exitPassCode: null,
          exitQrToken: null,
        },
      }),
      prisma.accessLog.create({
        data: {
          action: 'OUT',
          gateName: activeGate,
          passId: pass.id,
          guardId: req.user.id,
        },
      }),
    ]);

    const exitAlert = 'Your visitor, ' + pass.visitorName + ', has successfully exited the estate.';

    await notifyUser({
      userId: pass.resident.id,
      estateId: req.user.estateId,
      phoneNumber: pass.resident.phoneNumber,
      title: 'Visitor Exited Estate',
      message: exitAlert,
      type: 'VISITOR_EXITED',
      passId: pass.id,
      requiresAction: false,
    });

    await logAudit(req, 'EXIT_CONFIRMED', 'Signed out ' + pass.visitorName);

    res.json({
      message: 'Visitor signed out successfully and exit token invalidated.',
      residentNotification: exitAlert,
      pass: updatedPass,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getVisitorsInside = async (req, res) => {
  try {
    const visitors = await prisma.visitorPass.findMany({
      where: { estateId: req.user.estateId, status: { in: ['INSIDE', 'EXIT_REQUESTED'] } },
      include: {
        resident: { select: { fullName: true, phoneNumber: true } },
        house: { select: { houseNumber: true } },
      },
      orderBy: { enteredAt: 'asc' },
    });

    const formatted = visitors.map((v) => ({
      ...v,
      durationMinutes: v.enteredAt ? Math.floor((Date.now() - new Date(v.enteredAt).getTime()) / 60000) : 0,
    }));

    res.json({ count: formatted.length, visitors: formatted });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const logWalkInVisitor = async (req, res) => {
  try {
    const { visitorName, visitorPhone, purpose, houseNumber, additionalInfo } = req.body;
    const normalizedPhone = normalizePhone(visitorPhone);
    const estateId = req.user.estateId;

    const house = await prisma.house.findUnique({
      where: { estateId_houseNumber: { estateId, houseNumber: houseNumber.trim() } },
      include: { residents: { where: { isActive: true }, take: 1 } },
    });

    if (!house || house.residents.length === 0) {
      return res.status(404).json({ message: 'House number not found or has no active resident.' });
    }

    const blocked = await prisma.blockedVisitor.findFirst({
      where: {
        estateId,
        phoneNumber: normalizedPhone,
        OR: [{ scope: 'ESTATE' }, { scope: 'HOUSE', houseId: house.id }],
      },
    });
    if (blocked) {
      return res.status(403).json({ message: 'Visitor is blocked: ' + (blocked.reason || 'Security alert') });
    }

    const hostResident = house.residents[0];
    const passCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const validFrom = new Date();
    const validTo = new Date(Date.now() + 4 * 60 * 60 * 1000);

    const pass = await prisma.visitorPass.create({
      data: {
        estateId,
        visitorName,
        visitorPhone: normalizedPhone,
        purpose,
        additionalInfo,
        passCode,
        qrToken: 'WALKIN-' + passCode + '-' + Date.now(),
        status: 'PENDING',
        isWalkIn: true,
        verifiedById: req.user.id,
        validFrom,
        validTo,
        residentId: hostResident.id,
        houseId: house.id,
      },
    });

    await notifyUser({
      userId: hostResident.id,
      estateId,
      phoneNumber: hostResident.phoneNumber,
      title: 'Walk-In Visitor Request',
      message: visitorName + ' is at the gate asking to visit ' + house.houseNumber + ' (' + purpose + '). Please approve or reject.',
      type: 'WALKIN_REQUEST',
      passId: pass.id,
      requiresAction: true,
    });

    await logAudit(req, 'WALKIN_LOGGED', 'Logged walk-in ' + visitorName + ' for ' + house.houseNumber);

    res.status(201).json({
      message: 'Walk-in visitor logged. Awaiting resident approval.',
      pass,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getGuardVisitorHistory = async (req, res) => {
  try {
    const { name, phone, house, status, date } = req.query;
    const where = { estateId: req.user.estateId };
    if (name) where.visitorName = { contains: name, mode: 'insensitive' };
    if (phone) where.visitorPhone = { contains: phone };
    if (house) where.house = { houseNumber: { contains: house, mode: 'insensitive' } };
    if (status) where.status = status;
    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      where.createdAt = { gte: start, lte: end };
    }

    const records = await prisma.visitorPass.findMany({
      where,
      include: {
        resident: { select: { fullName: true, phoneNumber: true } },
        house: { select: { houseNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json({ count: records.length, records });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getGuardProfile = async (req, res) => {
  try {
    const officer = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        username: true,
        phoneNumber: true,
        staffId: true,
        assignedGate: true,
        dutyShift: true,
        role: true,
        isActive: true,
        estate: { select: { id: true, name: true } },
      },
    });
    res.json({ officer });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

