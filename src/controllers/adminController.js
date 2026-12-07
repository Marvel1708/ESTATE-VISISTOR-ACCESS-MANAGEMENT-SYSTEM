import bcrypt from 'bcryptjs';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';

const logAudit = async (actorId, estateId, action, details) => {
  await prisma.auditLog.create({ data: { actorId, estateId, action, details } });
};

export const getAdminDashboard = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const [
      totalResidents,
      totalHouses,
      totalSecurityOfficers,
      visitorsToday,
      currentlyInside,
      completedVisits,
      pendingApprovals,
      rejectedVisitors,
    ] = await Promise.all([
      prisma.user.count({ where: { estateId, role: 'RESIDENT' } }),
      prisma.house.count({ where: { estateId } }),
      prisma.user.count({ where: { estateId, role: 'GUARD' } }),
      prisma.visitorPass.count({ where: { estateId, createdAt: { gte: startOfToday } } }),
      prisma.visitorPass.count({ where: { estateId, status: { in: ['INSIDE', 'EXIT_REQUESTED'] } } }),
      prisma.visitorPass.count({ where: { estateId, status: 'EXITED' } }),
      prisma.visitorPass.count({ where: { estateId, status: 'PENDING' } }),
      prisma.visitorPass.count({ where: { estateId, status: 'REJECTED' } }),
    ]);

    res.json({
      totalResidents,
      totalHouses,
      totalSecurityOfficers,
      visitorsToday,
      currentlyInside,
      completedVisits,
      pendingApprovals,
      rejectedVisitors,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllUsers = async (req, res) => {
  try {
    const { role, search } = req.query;
    const where = { estateId: req.user.estateId };
    if (role) where.role = role;
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { phoneNumber: { contains: search } },
        { username: { contains: search, mode: 'insensitive' } },
        { staffId: { contains: search, mode: 'insensitive' } },
        { house: { houseNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        username: true,
        role: true,
        staffId: true,
        dutyShift: true,
        assignedGate: true,
        isActive: true,
        mustResetPassword: true,
        house: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ count: users.length, users });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createResidentAccount = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { fullName, phoneNumber, email, houseNumber, password } = req.body;
    if (!email) return res.status(400).json({ message: 'Enter an email address' });

    const normalizedPhone = normalizePhone(phoneNumber);
    const normalizedEmail = email.trim().toLowerCase();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ phoneNumber: normalizedPhone }, { email: normalizedEmail }] },
    });
    if (existing) return res.status(409).json({ message: 'Phone number or email already registered.' });

    let houseId = null;
    if (houseNumber) {
      const house = await prisma.house.findUnique({
        where: { estateId_houseNumber: { estateId, houseNumber: houseNumber.trim() } },
        include: { residents: { where: { isActive: true } } },
      });
      if (!house) return res.status(404).json({ message: 'House not found in this estate. Register the house first.' });
      if (house.residents.length > 0) return res.status(409).json({ message: 'This house is not vacant.' });
      houseId = house.id;
    }

    const hashedPassword = await bcrypt.hash(password || 'Resident@123', 10);
    const resident = await prisma.user.create({
      data: {
        fullName,
        phoneNumber: normalizedPhone,
        email: normalizedEmail,
        password: hashedPassword,
        role: 'RESIDENT',
        estateId,
        houseId,
        mustResetPassword: true,
      },
      include: { house: true },
    });

    await logAudit(req.user.id, estateId, 'RESIDENT_CREATED', 'Created resident ' + fullName);
    res.status(201).json({ message: 'Resident account created.', resident });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createGuardAccount = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { fullName, phoneNumber, email, username, staffId, dutyShift, assignedGate, password } = req.body;
    if (!email) return res.status(400).json({ message: 'Enter an email address' });

    const normalizedPhone = normalizePhone(phoneNumber);
    const normalizedEmail = email.trim().toLowerCase();
    const generatedStaffId = staffId || 'SEC-' + Date.now().toString().slice(-4);
    const hashedPassword = await bcrypt.hash(password || 'Guard@123', 10);

    const guard = await prisma.user.create({
      data: {
        fullName,
        phoneNumber: normalizedPhone,
        email: normalizedEmail,
        username: username || null,
        staffId: generatedStaffId,
        dutyShift: dutyShift || 'MORNING',
        assignedGate: assignedGate || 'Main Gate',
        password: hashedPassword,
        role: 'GUARD',
        estateId,
        mustResetPassword: true,
      },
    });

    await logAudit(req.user.id, estateId, 'GUARD_CREATED', 'Created security officer ' + fullName);
    res.status(201).json({ message: 'Security officer account created.', guard });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateUserAccount = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const target = await prisma.user.findFirst({ where: { id: req.params.userId, estateId } });
    if (!target) return res.status(404).json({ message: 'User not found in your estate.' });

    const { fullName, email, staffId, dutyShift, assignedGate, username } = req.body;
    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        ...(fullName !== undefined && { fullName }),
        ...(email !== undefined && { email: email.trim().toLowerCase() }),
        ...(staffId !== undefined && { staffId }),
        ...(dutyShift !== undefined && { dutyShift }),
        ...(assignedGate !== undefined && { assignedGate }),
        ...(username !== undefined && { username }),
      },
    });

    await logAudit(req.user.id, estateId, 'ACCOUNT_MODIFIED', 'Updated user account ' + updated.fullName);
    res.json({ message: 'User account updated.', user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const assignResidentHouse = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { houseNumber } = req.body;
    const target = await prisma.user.findFirst({ where: { id: req.params.userId, estateId } });
    if (!target) return res.status(404).json({ message: 'Resident not found in your estate.' });

    const house = await prisma.house.findUnique({
      where: { estateId_houseNumber: { estateId, houseNumber: houseNumber.trim() } },
      include: { residents: { where: { isActive: true, id: { not: target.id } } } },
    });
    if (!house) return res.status(404).json({ message: 'House not found in this estate.' });
    if (house.residents.length > 0) return res.status(409).json({ message: 'Target house is already occupied.' });

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: { houseId: house.id },
      include: { house: true },
    });

    await logAudit(req.user.id, estateId, 'HOUSE_ASSIGNED', 'Assigned ' + updated.fullName + ' to ' + house.houseNumber);
    res.json({ message: 'Resident linked to house.', user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const toggleUserStatus = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { isActive } = req.body;
    const activating = Boolean(isActive);

    const targetUser = await prisma.user.findFirst({ where: { id: req.params.userId, estateId } });
    if (!targetUser) return res.status(404).json({ message: 'User not found in your estate.' });

    if (activating && targetUser.role === 'RESIDENT' && targetUser.houseId) {
      const occupiedByOther = await prisma.user.findFirst({
        where: {
          estateId,
          houseId: targetUser.houseId,
          role: 'RESIDENT',
          isActive: true,
          id: { not: targetUser.id },
        },
      });
      if (occupiedByOther) {
        return res.status(409).json({
          message:
            'Cannot reactivate resident: This house is already occupied by ' +
            occupiedByOther.fullName +
            '. Reassign a vacant house first.',
        });
      }
    }

    const updated = await prisma.user.update({
      where: { id: targetUser.id },
      data: { isActive: activating },
    });

    await logAudit(
      req.user.id,
      estateId,
      activating ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
      (activating ? 'Activated ' : 'Deactivated ') + updated.fullName
    );

    res.json({ message: 'Account ' + (activating ? 'activated.' : 'deactivated.'), user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const adminResetUserPassword = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const target = await prisma.user.findFirst({ where: { id: req.params.userId, estateId } });
    if (!target) return res.status(404).json({ message: 'User not found in your estate.' });

    const { newPassword, forceChangeOnLogin } = req.body;
    const hashedPassword = await bcrypt.hash(newPassword || 'Estate@2026', 10);

    const updated = await prisma.user.update({
      where: { id: target.id },
      data: {
        password: hashedPassword,
        mustResetPassword: forceChangeOnLogin !== undefined ? Boolean(forceChangeOnLogin) : true,
      },
    });

    await logAudit(req.user.id, estateId, 'ADMIN_PASSWORD_RESET', 'Reset password for ' + updated.fullName);
    res.json({ message: 'Password reset successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const deleteUser = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const target = await prisma.user.findFirst({ where: { id: req.params.userId, estateId } });
    if (!target) return res.status(404).json({ message: 'User not found in your estate.' });

    await prisma.user.delete({ where: { id: target.id } });
    await logAudit(req.user.id, estateId, 'USER_DELETED', 'Deleted user ' + target.fullName);
    res.json({ message: 'User deleted.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllHouses = async (req, res) => {
  try {
    const houses = await prisma.house.findMany({
      where: { estateId: req.user.estateId },
      include: {
        residents: {
          where: { isActive: true },
          select: { id: true, fullName: true, email: true, phoneNumber: true, isActive: true },
        },
      },
      orderBy: { houseNumber: 'asc' },
    });

    const formatted = houses.map((h) => ({
      ...h,
      occupancyStatus: h.residents.length > 0 ? 'OCCUPIED' : 'VACANT',
      residentCount: h.residents.length,
    }));

    res.json({ count: formatted.length, houses: formatted });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createHouse = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { houseNumber, blockOrStreet, description } = req.body;
    const house = await prisma.house.create({
      data: { houseNumber: houseNumber.trim(), blockOrStreet, description, estateId },
    });
    await logAudit(req.user.id, estateId, 'HOUSE_CREATED', 'Created house ' + house.houseNumber);
    res.status(201).json({ message: 'House registered.', house });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateHouse = async (req, res) => {
  try {
    const existing = await prisma.house.findFirst({ where: { id: req.params.houseId, estateId: req.user.estateId } });
    if (!existing) return res.status(404).json({ message: 'House not found in your estate.' });

    const { houseNumber, blockOrStreet, description } = req.body;
    const house = await prisma.house.update({
      where: { id: existing.id },
      data: {
        ...(houseNumber && { houseNumber: houseNumber.trim() }),
        ...(blockOrStreet !== undefined && { blockOrStreet }),
        ...(description !== undefined && { description }),
      },
    });
    res.json({ message: 'House updated.', house });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllVisitors = async (req, res) => {
  try {
    const { status, house, residentId, search } = req.query;
    const where = { estateId: req.user.estateId };
    if (status) where.status = status;
    if (residentId) where.residentId = residentId;
    if (house) where.house = { houseNumber: { contains: house, mode: 'insensitive' } };
    if (search) {
      where.OR = [
        { visitorName: { contains: search, mode: 'insensitive' } },
        { visitorPhone: { contains: search } },
        { passCode: { contains: search, mode: 'insensitive' } },
      ];
    }

    const visitors = await prisma.visitorPass.findMany({
      where,
      include: {
        resident: { select: { fullName: true, phoneNumber: true } },
        house: true,
        accessLogs: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ count: visitors.length, visitors });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const adminCancelPass = async (req, res) => {
  try {
    const existing = await prisma.visitorPass.findFirst({ where: { id: req.params.id, estateId: req.user.estateId } });
    if (!existing) return res.status(404).json({ message: 'Pass not found in your estate.' });

    const pass = await prisma.visitorPass.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED' },
    });
    await logAudit(req.user.id, req.user.estateId, 'ADMIN_PASS_CANCELLED', 'Cancelled pass ' + pass.passCode);
    res.json({ message: 'Pass cancelled.', pass });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getVisitHistory = async (req, res) => {
  try {
    const { from, to, house, phone, name, action } = req.query;
    const where = { pass: { estateId: req.user.estateId } };
    if (action) where.action = action;
    if (from || to) {
      where.timestamp = {};
      if (from) where.timestamp.gte = new Date(from);
      if (to) where.timestamp.lte = new Date(to);
    }
    if (house) where.pass.house = { houseNumber: { contains: house, mode: 'insensitive' } };
    if (phone) where.pass.visitorPhone = { contains: phone };
    if (name) where.pass.visitorName = { contains: name, mode: 'insensitive' };

    const logs = await prisma.accessLog.findMany({
      where,
      include: {
        pass: { include: { house: true, resident: { select: { fullName: true, phoneNumber: true } } } },
        guard: { select: { fullName: true, staffId: true } },
      },
      orderBy: { timestamp: 'desc' },
    });

    res.json({ count: logs.length, logs });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const exportVisitHistoryCsv = async (req, res) => {
  try {
    const logs = await prisma.accessLog.findMany({
      where: { pass: { estateId: req.user.estateId } },
      include: {
        pass: { include: { house: true, resident: { select: { fullName: true } } } },
        guard: { select: { fullName: true, staffId: true } },
      },
      orderBy: { timestamp: 'desc' },
    });

    const header = 'Timestamp,Action,Gate,Visitor Name,Visitor Phone,House,Host Resident,Officer,Staff ID\n';
    const rows = logs
      .map(
        (l) =>
          '"' +
          l.timestamp.toISOString() +
          '","' +
          l.action +
          '","' +
          l.gateName +
          '","' +
          l.pass.visitorName +
          '","' +
          l.pass.visitorPhone +
          '","' +
          (l.pass.house?.houseNumber || '') +
          '","' +
          (l.pass.resident?.fullName || '') +
          '","' +
          l.guard.fullName +
          '","' +
          (l.guard.staffId || '') +
          '"'
      )
      .join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="estate-visit-report.csv"');
    res.send(header + rows);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAnalyticsReport = async (req, res) => {
  try {
    const period = req.query.period || 'daily';
    const now = new Date();
    const startDate = new Date();

    if (period === 'monthly') startDate.setDate(now.getDate() - 30);
    else if (period === 'weekly') startDate.setDate(now.getDate() - 7);
    else startDate.setHours(0, 0, 0, 0);

    const passes = await prisma.visitorPass.findMany({
      where: { estateId: req.user.estateId, createdAt: { gte: startDate } },
      include: { house: true },
    });

    const totalVisitors = passes.length;
    const completedVisits = passes.filter((p) => p.status === 'EXITED').length;
    const rejectedVisitors = passes.filter((p) => p.status === 'REJECTED').length;
    const currentlyInside = passes.filter((p) => ['INSIDE', 'EXIT_REQUESTED'].includes(p.status)).length;

    const durations = passes
      .filter((p) => p.enteredAt && p.exitedAt)
      .map((p) => (new Date(p.exitedAt) - new Date(p.enteredAt)) / 60000);
    const avgVisitDurationMinutes =
      durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

    const houseCounts = {};
    passes.forEach((p) => {
      const h = p.house?.houseNumber || 'Unassigned';
      houseCounts[h] = (houseCounts[h] || 0) + 1;
    });
    const mostVisitedHouses = Object.entries(houseCounts)
      .map(([houseNumber, visits]) => ({ houseNumber, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 5);

    res.json({
      period,
      startDate,
      totalVisitors,
      completedVisits,
      rejectedVisitors,
      currentlyInside,
      avgVisitDurationMinutes,
      mostVisitedHouses,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getEstateBlockedVisitors = async (req, res) => {
  try {
    const list = await prisma.blockedVisitor.findMany({
      where: { estateId: req.user.estateId, scope: 'ESTATE' },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ count: list.length, blockedVisitors: list });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const blockVisitorEstateWide = async (req, res) => {
  try {
    const estateId = req.user.estateId;
    const { fullName, phoneNumber, reason } = req.body;
    const blocked = await prisma.blockedVisitor.create({
      data: {
        fullName,
        phoneNumber: normalizePhone(phoneNumber),
        reason,
        scope: 'ESTATE',
        estateId,
      },
    });
    await logAudit(req.user.id, estateId, 'VISITOR_BLOCKED_ESTATE', 'Blocked ' + fullName);
    res.status(201).json({ message: 'Visitor blocked estate-wide.', blockedVisitor: blocked });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const unblockEstateVisitor = async (req, res) => {
  try {
    const existing = await prisma.blockedVisitor.findFirst({ where: { id: req.params.id, estateId: req.user.estateId } });
    if (!existing) return res.status(404).json({ message: 'Record not found.' });

    await prisma.blockedVisitor.delete({ where: { id: existing.id } });
    res.json({ message: 'Visitor unblocked.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAuditLogs = async (req, res) => {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { estateId: req.user.estateId },
      include: { actor: { select: { fullName: true, role: true, staffId: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ count: logs.length, logs });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getEstateSettings = async (req, res) => {
  try {
    const estate = await prisma.estate.findUnique({ where: { id: req.user.estateId } });
    res.json({ settings: estate });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateEstateSettings = async (req, res) => {
  try {
    const { estateName, passExpiryHours, requireResidentApprovalAtGate, estateRules } = req.body;
    const updated = await prisma.estate.update({
      where: { id: req.user.estateId },
      data: {
        ...(estateName !== undefined && { name: estateName }),
        ...(passExpiryHours !== undefined && { passExpiryHours: Number(passExpiryHours) }),
        ...(requireResidentApprovalAtGate !== undefined && {
          requireResidentApprovalAtGate: Boolean(requireResidentApprovalAtGate),
        }),
        ...(estateRules !== undefined && { estateRules }),
      },
    });

    await logAudit(req.user.id, req.user.estateId, 'SETTINGS_UPDATED', 'Updated estate settings');
    res.json({ message: 'Estate settings updated.', settings: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getInsideVisitors = async (req, res) => {
  try {
    const insidePasses = await prisma.visitorPass.findMany({
      where: {
        estateId: req.user.estateId,
        status: { in: ['INSIDE', 'EXIT_REQUESTED'] },
      },
      include: {
        house: {
          select: {
            id: true,
            houseNumber: true,
            streetName: true,
          },
        },
        resident: {
          select: {
            id: true,
            fullName: true,
            phoneNumber: true,
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    res.json({
      count: insidePasses.length,
      visitors: insidePasses,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
