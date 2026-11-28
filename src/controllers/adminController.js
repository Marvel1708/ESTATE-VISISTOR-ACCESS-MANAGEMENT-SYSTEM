import bcrypt from 'bcryptjs';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';

const logAudit = async (actorId, action, details) => {
  await prisma.auditLog.create({ data: { actorId, action, details } });
};

// 1. ADMINISTRATIVE OVERVIEW (8 KPI CARDS) (GET /api/admin/dashboard)
export const getAdminDashboard = async (_req, res) => {
  try {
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
      prisma.user.count({ where: { role: 'RESIDENT' } }),
      prisma.house.count(),
      prisma.user.count({ where: { role: 'GUARD' } }),
      prisma.visitorPass.count({ where: { createdAt: { gte: startOfToday } } }),
      prisma.visitorPass.count({ where: { status: { in: ['INSIDE', 'EXIT_REQUESTED'] } } }),
      prisma.visitorPass.count({ where: { status: 'EXITED' } }),
      prisma.visitorPass.count({ where: { status: 'PENDING' } }),
      prisma.visitorPass.count({ where: { status: 'REJECTED' } }),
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

// 2. RESIDENT & SECURITY PERSONNEL LIST / SEARCH (GET /api/admin/users)
export const getAllUsers = async (req, res) => {
  try {
    const { role, search } = req.query;
    const where = {};
    if (role) where.role = role;
    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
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
        phoneNumber: true,
        username: true,
        email: true,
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


// 3. ADMIN CREATES RESIDENT ACCOUNT (POST /api/admin/residents)
export const createResidentAccount = async (req, res) => {
  try {
    const { fullName, phoneNumber, email, houseNumber, password } = req.body;
    const normalizedPhone = normalizePhone(phoneNumber);

    const existing = await prisma.user.findUnique({ where: { phoneNumber: normalizedPhone } });
    if (existing) return res.status(409).json({ message: 'Phone number already registered.' });

    let houseId = null;
    if (houseNumber) {
      const house = await prisma.house.findUnique({
        where: { houseNumber: houseNumber.trim() },
        include: { residents: { where: { isActive: true } } },
      });
      if (!house) {
        return res.status(404).json({ message: 'House not found. Please register the house first.' });
      }
      if (house.residents.length > 0) {
        return res.status(409).json({ message: 'This house is not vacant.' });
      }
      houseId = house.id;
    }

    const hashedPassword = await bcrypt.hash(password || 'Resident@123', 10);
    const resident = await prisma.user.create({
      data: {
        fullName,
        phoneNumber: normalizedPhone,
        email: email || null,
        password: hashedPassword,
        role: 'RESIDENT',
        houseId,
        mustResetPassword: true,
      },
      include: { house: true },
    });

    await logAudit(req.user.id, 'RESIDENT_CREATED', 'Created resident ' + fullName + ' (' + normalizedPhone + ')');
    res.status(201).json({ message: 'Resident account created.', resident });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 4. ADMIN CREATES SECURITY OFFICER ACCOUNT (POST /api/admin/guards)
export const createGuardAccount = async (req, res) => {
  try {
    const { fullName, phoneNumber, username, staffId, dutyShift, assignedGate, password } = req.body;
    const normalizedPhone = normalizePhone(phoneNumber);

    const generatedStaffId = staffId || 'SEC-' + Date.now().toString().slice(-4);
    const hashedPassword = await bcrypt.hash(password || 'Guard@123', 10);

    const guard = await prisma.user.create({
      data: {
        fullName,
        phoneNumber: normalizedPhone,
        username: username || null,
        staffId: generatedStaffId,
        dutyShift: dutyShift || 'MORNING',
        assignedGate: assignedGate || 'Main Gate',
        password: hashedPassword,
        role: 'GUARD',
        mustResetPassword: true,
      },
    });

    await logAudit(req.user.id, 'GUARD_CREATED', 'Created security officer ' + fullName + ' (Staff ID: ' + guard.staffId + ')');
    res.status(201).json({ message: 'Security officer account created.', guard });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 5. UPDATE USER DETAILS / SHIFT / STAFF ID (PATCH /api/admin/users/:userId)
export const updateUserAccount = async (req, res) => {
  try {
    const { fullName, email, staffId, dutyShift, assignedGate, username } = req.body;
    const updated = await prisma.user.update({
      where: { id: req.params.userId },
      data: {
        ...(fullName !== undefined && { fullName }),
        ...(email !== undefined && { email }),
        ...(staffId !== undefined && { staffId }),
        ...(dutyShift !== undefined && { dutyShift }),
        ...(assignedGate !== undefined && { assignedGate }),
        ...(username !== undefined && { username }),
      },
    });

    await logAudit(req.user.id, 'ACCOUNT_MODIFIED', 'Updated user account ' + updated.fullName);
    res.json({ message: 'User account updated.', user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 6. ASSIGN OR LINK RESIDENT TO HOUSE (PATCH /api/admin/users/:userId/house)
export const assignResidentHouse = async (req, res) => {
  try {
    const { houseNumber } = req.body;
    const house = await prisma.house.upsert({
      where: { houseNumber: houseNumber.trim() },
      update: {},
      create: { houseNumber: houseNumber.trim() },
    });

    const updated = await prisma.user.update({
      where: { id: req.params.userId },
      data: { houseId: house.id },
      include: { house: true },
    });

    await logAudit(req.user.id, 'HOUSE_ASSIGNED', 'Assigned ' + updated.fullName + ' to ' + house.houseNumber);
    res.json({ message: 'Resident linked to house.', user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// 7. ACTIVATE OR DEACTIVATE ACCOUNT (PATCH /api/admin/users/:userId/status)
export const toggleUserStatus = async (req, res) => {
  try {
    const { isActive } = req.body;
    const activating = Boolean(isActive);

    const targetUser = await prisma.user.findUnique({ where: { id: req.params.userId } });
    if (!targetUser) return res.status(404).json({ message: 'User not found.' });

    if (activating && targetUser.role === 'RESIDENT' && targetUser.houseId) {
      const occupiedByOther = await prisma.user.findFirst({
        where: {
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
      where: { id: req.params.userId },
      data: { isActive: activating },
    });

    await logAudit(
      req.user.id,
      activating ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
      (activating ? 'Activated ' : 'Deactivated ') + updated.fullName
    );

    res.json({ message: 'Account ' + (activating ? 'activated.' : 'deactivated.'), user: updated });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 8. ADMIN PASSWORD RESET / FORCE RESET (POST /api/admin/users/:userId/reset-password)
export const adminResetUserPassword = async (req, res) => {
  try {
    const { newPassword, forceChangeOnLogin } = req.body;
    const hashedPassword = await bcrypt.hash(newPassword || 'Estate@2026', 10);

    const updated = await prisma.user.update({
      where: { id: req.params.userId },
      data: {
        password: hashedPassword,
        mustResetPassword: forceChangeOnLogin !== undefined ? Boolean(forceChangeOnLogin) : true,
      },
    });

    await logAudit(req.user.id, 'ADMIN_PASSWORD_RESET', 'Reset password for ' + updated.fullName);
    res.json({ message: 'Password reset successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


// 9. DELETE USER (DELETE /api/admin/users/:userId)
export const deleteUser = async (req, res) => {
  try {
    await prisma.user.delete({ where: { id: req.params.userId } });
    await logAudit(req.user.id, 'USER_DELETED', 'Deleted user ID ' + req.params.userId);
    res.json({ message: 'User deleted.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// 10. HOUSE MANAGEMENT (GET, POST, PATCH /api/admin/houses)
export const getAllHouses = async (_req, res) => {
  try {
    const houses = await prisma.house.findMany({
      include: {
        residents: {
          select: { id: true, fullName: true, phoneNumber: true, isActive: true },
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
    const { houseNumber, blockOrStreet, description } = req.body;
    const house = await prisma.house.create({
      data: { houseNumber: houseNumber.trim(), blockOrStreet, description },
    });
    await logAudit(req.user.id, 'HOUSE_CREATED', 'Created house ' + house.houseNumber);
    res.status(201).json({ message: 'House registered.', house });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateHouse = async (req, res) => {
  try {
const { houseNumber, blockOrStreet, description } = req.body;
const house = await prisma.house.update({
where: { id: req.params.houseId },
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
// 11. OVERALL VISITOR REGISTER & FILTERING (GET /api/admin/visitors)
export const getAllVisitors = async (req, res) => {
try {
const { status, house, residentId, search } = req.query;
const where = {};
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
// 12. CANCEL PASS (PATCH /api/admin/passes/:id/cancel)
export const adminCancelPass = async (req, res) => {
try {
const pass = await prisma.visitorPass.update({
where: { id: req.params.id },
data: { status: 'CANCELLED' },
});
await logAudit(req.user.id, 'ADMIN_PASS_CANCELLED', 'Cancelled pass ' + pass.passCode);
res.json({ message: 'Pass cancelled.', pass });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
// 13. VISIT HISTORY & CSV EXPORT (GET /api/admin/visit-history & /export)
export const getVisitHistory = async (req, res) => {
try {
const { from, to, house, phone, name, action } = req.query;
const where = {};
if (action) where.action = action;
if (from || to) {
where.timestamp = {};
if (from) where.timestamp.gte = new Date(from);
if (to) where.timestamp.lte = new Date(to);
}
if (house || phone || name) {
where.pass = {};
if (house) where.pass.house = { houseNumber: { contains: house, mode: 'insensitive' } };
if (phone) where.pass.visitorPhone = { contains: phone };
if (name) where.pass.visitorName = { contains: name, mode: 'insensitive' };
}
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
export const exportVisitHistoryCsv = async (_req, res) => {
try {
const logs = await prisma.accessLog.findMany({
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
// 14. DAILY, WEEKLY & MONTHLY REPORTS (GET /api/admin/reports?period=daily|weekly|monthly)
export const getAnalyticsReport = async (req, res) => {
try {
const period = req.query.period || 'daily';
const now = new Date();
const startDate = new Date();
if (period === 'monthly') startDate.setDate(now.getDate() - 30);
else if (period === 'weekly') startDate.setDate(now.getDate() - 7);
else startDate.setHours(0, 0, 0, 0);
const passes = await prisma.visitorPass.findMany({
where: { createdAt: { gte: startDate } },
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
// 15. BLOCKED VISITORS (ESTATE-WIDE) (GET, POST, DELETE /api/admin/blocked-visitors)
export const getEstateBlockedVisitors = async (_req, res) => {
try {
const list = await prisma.blockedVisitor.findMany({
where: { scope: 'ESTATE' },
orderBy: { createdAt: 'desc' },
});
res.json({ count: list.length, blockedVisitors: list });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
export const blockVisitorEstateWide = async (req, res) => {
try {
const { fullName, phoneNumber, reason } = req.body;
const blocked = await prisma.blockedVisitor.create({
data: {
fullName,
phoneNumber: normalizePhone(phoneNumber),
reason,
scope: 'ESTATE',
},
});
await logAudit(req.user.id, 'VISITOR_BLOCKED_ESTATE', 'Blocked ' + fullName + ' (' + phoneNumber + ')');
res.status(201).json({ message: 'Visitor blocked estate-wide.', blockedVisitor: blocked });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
export const unblockEstateVisitor = async (req, res) => {
try {
await prisma.blockedVisitor.delete({ where: { id: req.params.id } });
res.json({ message: 'Visitor unblocked.' });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
// 16. AUDIT LOGS (GET /api/admin/audit-logs)
export const getAuditLogs = async (_req, res) => {
try {
const logs = await prisma.auditLog.findMany({
include: { actor: { select: { fullName: true, role: true, staffId: true } } },
orderBy: { createdAt: 'desc' },
take: 200,
});
res.json({ count: logs.length, logs });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
// 17. ESTATE SETTINGS (GET & PUT /api/admin/settings)
export const getEstateSettings = async (_req, res) => {
try {
let estate = await prisma.estate.findFirst();
if (!estate) {
estate = await prisma.estate.create({ data: {} });
}
res.json({ settings: estate });
} catch (error) {
res.status(500).json({ message: error.message });
}
};
export const updateEstateSettings = async (req, res) => {
try {
const { estateName, passExpiryHours, requireResidentApprovalAtGate, estateRules } = req.body;
let estate = await prisma.estate.findFirst();
if (!estate) {
estate = await prisma.estate.create({ data: {} });
}
const updated = await prisma.estate.update({
where: { id: estate.id },
data: {
...(estateName !== undefined && { name: estateName }),
...(passExpiryHours !== undefined && { passExpiryHours: Number(passExpiryHours) }),
...(requireResidentApprovalAtGate !== undefined && {
requireResidentApprovalAtGate: Boolean(requireResidentApprovalAtGate),
}),
...(estateRules !== undefined && { estateRules }),
},
});
await logAudit(req.user.id, 'SETTINGS_UPDATED', 'Updated estate settings');
res.json({ message: 'Estate settings updated.', settings: updated });
} catch (error) {
res.status(500).json({ message: error.message });
}
};