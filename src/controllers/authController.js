import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';
import { createToken } from '../utils/jwt.js';


const register = async (req, res) => {
  try {
    const { fullName, phoneNumber, email, houseNumber, password, role, adminCode } = req.body;
    const normalizedPhone = normalizePhone(phoneNumber);
    const targetRole = role === 'ADMIN' ? 'ADMIN' : 'RESIDENT';

    if (targetRole === 'ADMIN' && adminCode !== process.env.ADMIN_SECRET_CODE) {
      return res.status(403).json({ message: 'Invalid admin secret code.' });
    }

    const existing = await prisma.user.findUnique({ where: { phoneNumber: normalizedPhone } });
    if (existing) {
      return res.status(409).json({ message: 'Phone number already registered.' });
    }

    let houseId = null;
    if (targetRole === 'RESIDENT') {
      if (!houseNumber || !houseNumber.trim()) {
        return res.status(400).json({ message: 'House number is required for resident registration.' });
      }

      const house = await prisma.house.findUnique({
        where: { houseNumber: houseNumber.trim() },
        include: { residents: { where: { isActive: true } } },
      });

      if (!house) {
        return res.status(404).json({
          message: 'House number is not registered in this estate. Please contact Estate Admin.',
        });
      }

      if (house.residents.length > 0) {
        return res.status(409).json({
          message: 'This house is not vacant. It is already occupied by a resident.',
        });
      }

      houseId = house.id;
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        fullName: fullName.trim(),
        phoneNumber: normalizedPhone,
        email: email ? email.trim().toLowerCase() : null,
        password: hashedPassword,
        role: targetRole,
        houseId,
      },
      include: { house: true },
    });

    res.status(201).json({
      message: user.role + ' registered successfully!',
      token: createToken(user),
      user: {
        id: user.id,
        fullName: user.fullName,
        phoneNumber: user.phoneNumber,
        houseNumber: user.house?.houseNumber || null,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


export const registerResident = async (req, res) => {
  req.body = { ...req.body, role: 'RESIDENT' };
  return register(req, res);
};

export const registerAdmin = async (req, res) => {
  req.body = { ...req.body, role: 'ADMIN' };
  return register(req, res);
};

export const login = async (req, res) => {
  try {
    const identifier = req.body.phoneNumber?.trim();
    const { password } = req.body;
    const normalizedPhone = normalizePhone(identifier);

    const user = await prisma.user.findFirst({
      where: { OR: [{ phoneNumber: normalizedPhone }, { username: identifier }] },
      include: { house: true },
    });

    if (!user || !user.password) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: 'Account is deactivated. Contact Estate Management.' });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    res.json({
      message: 'Login successful!',
      token: createToken(user),
      mustResetPassword: user.mustResetPassword,
      user: {
        id: user.id,
        fullName: user.fullName,
        username: user.username,
        staffId: user.staffId,
        dutyShift: user.dutyShift,
        assignedGate: user.assignedGate,
        phoneNumber: user.phoneNumber,
        houseNumber: user.house?.houseNumber || null,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const sendOtp = async (req, res) => {
  try {
    const normalizedPhone = normalizePhone(req.body.phoneNumber);
    const user = await prisma.user.findUnique({ where: { phoneNumber: normalizedPhone } });
    if (!user) return res.status(404).json({ message: 'No account found with this phone number.' });

    const code = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await prisma.otpCode.create({ data: { phoneNumber: normalizedPhone, code, expiresAt } });
    res.json({ message: 'OTP generated.', otpCode: code });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const verifyOtp = async (req, res) => {
  try {
    const normalizedPhone = normalizePhone(req.body.phoneNumber);
    const record = await prisma.otpCode.findFirst({
      where: { phoneNumber: normalizedPhone, code: req.body.otpCode, used: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return res.status(400).json({ message: 'Invalid or expired OTP.' });
    res.json({ message: 'OTP verified.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const normalizedPhone = normalizePhone(req.body.phoneNumber);
    const otpCode = req.body.otpCode?.toString().trim();
    const { newPassword } = req.body;

    const record = await prisma.otpCode.findFirst({
      where: { phoneNumber: normalizedPhone, code: otpCode, used: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return res.status(400).json({ message: 'Invalid or expired OTP.' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({
        where: { phoneNumber: normalizedPhone },
        data: { password: hashedPassword, mustResetPassword: false },
      }),
      prisma.otpCode.update({ where: { id: record.id }, data: { used: true } }),
    ]);

    res.json({ message: 'Password reset successful.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const isValid = await bcrypt.compare(currentPassword, req.user.password);
    if (!isValid) return res.status(401).json({ message: 'Current password is incorrect.' });

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { password: hashedPassword, mustResetPassword: false },
    });

    res.json({ message: 'Password changed successfully.' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

