import crypto from 'crypto';
import prisma from '../config/db.js';

const generateCode = (prefix = '') =>
  `${prefix}${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

export const getGuardDashboard = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    if (!estateId) {
      return res.status(400).json({ message: 'Guard is not assigned to any estate.' });
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [insideNow, expectedToday, pendingWalkIns, entriesToday, exitsToday] =
      await Promise.all([
        prisma.visitorPass.count({
          where: { estateId, status: { in: ['INSIDE', 'EXIT_REQUESTED'] } },
        }),
        prisma.visitorPass.count({
          where: {
            estateId,
            status: { in: ['ACTIVE', 'APPROVED'] },
            validTo: { gte: new Date() },
          },
        }),
        prisma.visitorPass.count({
          where: { estateId, status: 'PENDING', isWalkIn: true },
        }),
        prisma.accessLog.count({
          where: { action: 'IN', timestamp: { gte: startOfToday }, pass: { estateId } },
        }),
        prisma.accessLog.count({
          where: { action: 'OUT', timestamp: { gte: startOfToday }, pass: { estateId } },
        }),
      ]);

    res.json({ insideNow, expectedToday, pendingWalkIns, entriesToday, exitsToday });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getVisitorsInside = async (req, res) => {
  try {
    const visitors = await prisma.visitorPass.findMany({
      where: {
        estateId: req.user.estateId,
        status: { in: ['INSIDE', 'EXIT_REQUESTED'] },
      },
      include: {
        house: { select: { id: true, houseNumber: true, blockOrStreet: true } },
        resident: { select: { id: true, fullName: true, phoneNumber: true } },
      },
      orderBy: { enteredAt: 'desc' },
    });

    res.json({ count: visitors.length, visitors });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getGuardVisitorHistory = async (req, res) => {
  try {
    const logs = await prisma.accessLog.findMany({
      where: { pass: { estateId: req.user.estateId } },
      include: {
        pass: {
          include: {
            house: { select: { id: true, houseNumber: true, blockOrStreet: true } },
            resident: { select: { id: true, fullName: true, phoneNumber: true } },
          },
        },
        guard: { select: { id: true, fullName: true, staffId: true, assignedGate: true } },
      },
      orderBy: { timestamp: 'desc' },
    });

    res.json({ count: logs.length, logs });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getGuardProfile = async (req, res) => {
  try {
    const guard = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: {
        id: true,
        fullName: true,
        email: true,
        username: true,
        staffId: true,
        dutyShift: true,
        assignedGate: true,
        phoneNumber: true,
        role: true,
        estateId: true,
        estate: { select: { id: true, name: true, estateCode: true } },
      },
    });

    res.json({ user: guard });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyPass = async (req, res) => {
  try {
    const passCode = req.body.passCode?.trim().toUpperCase();
    const qrToken = req.body.qrToken?.trim();

    if (!passCode && !qrToken) {
      return res.status(400).json({ message: 'Provide either passCode or qrToken.' });
    }

    const pass = await prisma.visitorPass.findUnique({
      where: passCode ? { passCode } : { qrToken },
      include: {
        house: { select: { id: true, houseNumber: true, blockOrStreet: true } },
        resident: { select: { id: true, fullName: true, phoneNumber: true } },
      },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Invalid visitor pass code or QR token.' });
    }

    if (pass.estateId !== req.user.estateId) { 
      return res.status(403).json({
        message: 'Access denied: This visitor pass belongs to a different estate.',
      });
    }

    const blocked = await prisma.blockedVisitor.findFirst({
      where: {
        estateId: req.user.estateId,
        phoneNumber: pass.visitorPhone,
        OR: [{ scope: 'ESTATE' }, { houseId: pass.houseId }],
      },
    });

    if (blocked) {
      return res.status(403).json({
        message: `Visitor is blocked (${blocked.reason || 'Restricted visitor'}).`,
      });
    }

    if (!['ACTIVE', 'APPROVED'].includes(pass.status)) {
      return res.status(400).json({
        message: `Pass cannot be used for entry (current status: ${pass.status}).`,
        pass,
      });
    }

    if (new Date() > new Date(pass.validTo)) {
      await prisma.visitorPass.update({
        where: { id: pass.id },
        data: { status: 'EXPIRED' },
      });
      return res.status(400).json({ message: 'Visitor pass has expired.' });
    }

    await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { verifiedById: req.user.id },
    });

    res.json({ message: 'Visitor pass verified and valid for entry.', pass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const requestEntryPermission = async (req, res) => {
  try {
    const passId = req.body.passId || req.params.passId;
    if (!passId) {
      return res.status(400).json({ message: 'passId is required.' });
    }

    const pass = await prisma.visitorPass.findUnique({
      where: { id: passId },
      include: { house: true, resident: true },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Visitor pass not found.' });
    }

    if (pass.estateId !== req.user.estateId) {
      return res.status(403).json({
        message: 'Access denied: This visitor pass belongs to a different estate.',
      });
    }

    const updatedPass = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { status: 'PENDING', verifiedById: req.user.id },
    });

    await prisma.notification.create({
      data: {
        title: 'Visitor Awaiting Gate Approval',
        message: `${pass.visitorName} is at the gate for House ${pass.house?.houseNumber || ''}. Please approve entry.`,
        type: 'VISITOR_ARRIVAL',
        actionStatus: 'PENDING',
        passId: pass.id,
        userId: pass.residentId,
        estateId: req.user.estateId,
      },
    });

    res.json({ message: 'Entry approval request sent to resident.', pass: updatedPass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const confirmEntry = async (req, res) => {
  try {
    const passId = req.body.passId || req.params.passId;
    const { gateName } = req.body;
    if (!passId) {
      return res.status(400).json({ message: 'passId is required.' });
    }

    const pass = await prisma.visitorPass.findUnique({
      where: { id: passId },
      include: { house: true, resident: true },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Visitor pass not found.' });
    }

    if (pass.estateId !== req.user.estateId) {
      return res.status(403).json({
        message: 'Access denied: This visitor pass belongs to a different estate.',
      });
    }

    if (!['ACTIVE', 'APPROVED'].includes(pass.status)) {
      return res.status(400).json({
        message: `Cannot confirm entry when pass status is ${pass.status}.`,
      });
    }

    const gate = gateName?.trim() || req.user.assignedGate || 'Main Gate';

    const updatedPass = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: {
        status: 'INSIDE',
        enteredAt: new Date(),
        admittedById: req.user.id,
      },
      include: { house: true, resident: true },
    });

    await prisma.accessLog.create({
      data: {
        action: 'IN',
        gateName: gate,
        passId: pass.id,
        guardId: req.user.id,
      },
    });

    await prisma.notification.create({
      data: {
        title: 'Visitor Arrived',
        message: `${pass.visitorName} has entered the estate via ${gate}.`,
        type: 'VISITOR_ENTERED',
        passId: pass.id,
        userId: pass.residentId,
        estateId: req.user.estateId,
      },
    });

    res.json({ message: 'Visitor entry confirmed.', pass: updatedPass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyExitPass = async (req, res) => {
  try {
    const exitPassCode = req.body.exitPassCode?.trim().toUpperCase();
    const exitQrToken = req.body.exitQrToken?.trim();

    if (!exitPassCode && !exitQrToken) {
      return res.status(400).json({ message: 'Provide either exitPassCode or exitQrToken.' });
    }

    const pass = await prisma.visitorPass.findUnique({
      where: exitPassCode ? { exitPassCode } : { exitQrToken },
      include: {
        house: { select: { id: true, houseNumber: true, blockOrStreet: true } },
        resident: { select: { id: true, fullName: true, phoneNumber: true } },
      },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Invalid exit pass code or exit QR token.' });
    }

    if (pass.estateId !== req.user.estateId) {
      return res.status(403).json({
        message: 'Access denied: This exit pass belongs to a different estate.',
      });
    }

    if (pass.status !== 'EXIT_REQUESTED') {
      return res.status(400).json({
        message: `Exit pass cannot be verified (current status: ${pass.status}).`,
        pass,
      });
    }

    await prisma.visitorPass.update({
      where: { id: pass.id },
      data: { exitVerifiedById: req.user.id },
    });

    res.json({ message: 'Exit pass verified and valid for sign-out.', pass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const confirmSignOut = async (req, res) => {
  try {
    const passId = req.body.passId || req.params.passId;
    const { gateName } = req.body;
    if (!passId) {
      return res.status(400).json({ message: 'passId is required.' });
    }

    const pass = await prisma.visitorPass.findUnique({
      where: { id: passId },
      include: { house: true, resident: true },
    });

    if (!pass) {
      return res.status(404).json({ message: 'Visitor pass not found.' });
    }

    if (pass.estateId !== req.user.estateId) {
      return res.status(403).json({
        message: 'Access denied: This visitor pass belongs to a different estate.',
      });
    }

    if (!['INSIDE', 'EXIT_REQUESTED'].includes(pass.status)) {
      return res.status(400).json({
        message: `Cannot sign out visitor when pass status is ${pass.status}.`,
      });
    }

    const gate = gateName?.trim() || req.user.assignedGate || 'Main Gate';

    const updatedPass = await prisma.visitorPass.update({
      where: { id: pass.id },
      data: {
        status: 'EXITED',
        exitedAt: new Date(),
        exitedById: req.user.id,
      },
      include: { house: true, resident: true },
    });

    await prisma.accessLog.create({
      data: {
        action: 'OUT',
        gateName: gate,
        passId: pass.id,
        guardId: req.user.id,
      },
    });

    await prisma.notification.create({
      data: {
        title: 'Visitor Exited',
        message: `${pass.visitorName} has signed out via ${gate}.`,
        type: 'VISITOR_EXITED',
        passId: pass.id,
        userId: pass.residentId,
        estateId: req.user.estateId,
      },
    });

    res.json({ message: 'Visitor sign-out confirmed.', pass: updatedPass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const logWalkInVisitor = async (req, res) => {
  try {
    const { visitorName, visitorPhone, houseId, purpose, additionalInfo } = req.body;
    if (!visitorName || !visitorPhone || !houseId) {
      return res.status(400).json({
        message: 'visitorName, visitorPhone, and houseId are required.',
      });
    }

    const house = await prisma.house.findFirst({
      where: { id: houseId, estateId: req.user.estateId },
      include: {
        residents: { where: { isActive: true }, take: 1 },
        estate: true,
      },
    });

    if (!house) {
      return res.status(404).json({ message: 'House not found in your estate.' });
    }

    const hostResident = house.residents[0];
    if (!hostResident) {
      return res.status(400).json({
        message: 'No active resident registered for this house to approve walk-ins.',
      });
    }

    const blocked = await prisma.blockedVisitor.findFirst({
      where: {
        estateId: req.user.estateId,
        phoneNumber: visitorPhone.trim(),
        OR: [{ scope: 'ESTATE' }, { houseId: house.id }],
      },
    });

    if (blocked) {
      return res.status(403).json({
        message: `Visitor is blocked (${blocked.reason || 'Restricted visitor'}).`,
      });
    }

    const expiryHours = house.estate?.passExpiryHours || 4;
    const validTo = new Date(Date.now() + expiryHours * 60 * 60 * 1000);

    const pass = await prisma.visitorPass.create({
      data: {
        visitorName: visitorName.trim(),
        visitorPhone: visitorPhone.trim(),
        purpose: purpose?.trim() || 'Walk-in Visit',
        additionalInfo: additionalInfo?.trim() || null,
        passCode: generateCode('WLK-'),
        qrToken: crypto.randomUUID(),
        status: 'PENDING',
        isWalkIn: true,
        validTo,
        estateId: req.user.estateId,
        residentId: hostResident.id,
        houseId: house.id,
        verifiedById: req.user.id,
      },
    });

    await prisma.notification.create({
      data: {
        title: 'Walk-In Visitor at Gate',
        message: `${visitorName.trim()} (${visitorPhone.trim()}) is at the gate requesting entry to House ${house.houseNumber}.`,
        type: 'WALKIN_REQUEST',
        actionStatus: 'PENDING',
        passId: pass.id,
        userId: hostResident.id,
        estateId: req.user.estateId,
      },
    });

    res.status(201).json({
      message: 'Walk-in request logged and sent to resident for approval.',
      pass,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


