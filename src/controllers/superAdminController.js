import crypto from 'crypto';
import prisma from '../config/db.js';

const generateEstateCode = () => {
  return 'EST-' + crypto.randomBytes(3).toString('hex').toUpperCase();
};

export const createEstate = async (req, res) => {
  try {
    const { name, address } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Estate name is required.' });
    }

    const existing = await prisma.estate.findUnique({ where: { name: name.trim() } });
    if (existing) {
      return res.status(409).json({ message: 'An estate with this name already exists.' });
    }

    const estateCode = generateEstateCode();
    const estate = await prisma.estate.create({
      data: {
        name: name.trim(),
        estateCode,
        address: address ? address.trim() : null,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        estateId: estate.id,
        action: 'ESTATE_CREATED',
        details: `Super Admin created estate ${estate.name} (${estate.estateCode})`,
      },
    });

    res.status(201).json({
      message: 'Estate onboarded successfully.',
      estate,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const listAllEstates = async (_req, res) => {
  try {
    const estates = await prisma.estate.findMany({
      include: {
        _count: {
          select: { houses: true, users: true, passes: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({ count: estates.length, estates });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const toggleEstateStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const estate = await prisma.estate.findUnique({ where: { id } });
    if (!estate) return res.status(404).json({ message: 'Estate not found.' });

    const updated = await prisma.estate.update({
      where: { id },
      data: { isActive: !estate.isActive },
    });

    await prisma.auditLog.create({
      data: {
        actorId: req.user.id,
        estateId: estate.id,
        action: 'ESTATE_STATUS_TOGGLED',
        details: `Set estate ${estate.name} isActive to ${updated.isActive}`,
      },
    });

    res.json({
      message: `Estate ${updated.isActive ? 'activated' : 'suspended'} successfully.`,
      estate: updated,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getPlatformStats = async (_req, res) => {
  try {
    const [totalEstates, activeEstates, totalUsers, totalHouses, totalPasses, activeInside] =
      await Promise.all([
        prisma.estate.count(),
        prisma.estate.count({ where: { isActive: true } }),
        prisma.user.count({ where: { role: { not: 'SUPER_ADMIN' } } }),
        prisma.house.count(),
        prisma.visitorPass.count(),
        prisma.visitorPass.count({ where: { status: { in: ['INSIDE', 'EXIT_REQUESTED'] } } }),
      ]);

    res.json({
      totalEstates,
      activeEstates,
      totalUsers,
      totalHouses,
      totalPasses,
      activeInside,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllEstates = listAllEstates;
export const getPlatformDashboard = getPlatformStats;
