import crypto from 'crypto';
import prisma from '../config/db.js';

export const getPlatformDashboard = async (_req, res) => {
  try {
    const [totalEstates, activeEstates, totalUsers, totalPasses] = await Promise.all([
      prisma.estate.count(),
      prisma.estate.count({ where: { isActive: true } }),
      prisma.user.count(),
      prisma.visitorPass.count(),
    ]);
    res.json({ totalEstates, activeEstates, totalUsers, totalPasses });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getAllEstates = async (_req, res) => {
  try {
    const estates = await prisma.estate.findMany({
      include: {
        _count: { select: { houses: true, users: true, passes: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ count: estates.length, estates });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createEstate = async (req, res) => {
  try {
    const { name, address, estateCode } = req.body;
    if (!name || !name.trim()) return res.status(400).json({ message: 'Estate name is required.' });

    const code = (estateCode || 'EST-' + crypto.randomBytes(3).toString('hex')).trim().toUpperCase();
    const estate = await prisma.estate.create({
      data: { name: name.trim(), code, estateCode: code, address: address?.trim() || null },
    });

    res.status(201).json({
      message: 'Estate created. Share the secret estateCode with the Estate Admin to register.',
      estate,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const toggleEstateStatus = async (req, res) => {
  try {
    const { isActive } = req.body;
    const estate = await prisma.estate.update({
      where: { id: req.params.estateId },
      data: { isActive: Boolean(isActive) },
    });
    res.json({ message: 'Estate status updated.', estate });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

