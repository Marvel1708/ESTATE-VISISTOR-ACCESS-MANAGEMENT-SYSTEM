import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../config/db.js';
import { normalizePhone } from '../utils/phone.js';
import { createToken } from '../utils/jwt.js';
import { sendResetPasswordEmail } from '../utils/email.js';

export const getPublicEstates = async (_req, res) => {
  try {
    const estates = await prisma.estate.findMany({
      where: { isActive: true },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
    res.json({
      count: estates.length,
      estates: estates.map((e) => e.name),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};


export const registerSuperAdmin = async (req, res) => {
  try {
    const { fullName, phoneNumber, email, password, superAdminCode } = req.body;
    if (superAdminCode !== process.env.SUPER_ADMIN_SECRET_CODE) {
      return res.status(403).json({ message: 'Invalid Super Admin code.' });
    }

    const normalizedPhone = normalizePhone(phoneNumber);
    const normalizedEmail = email.trim().toLowerCase();

    const exists = await prisma.user.findFirst({
      where: { OR: [{ phoneNumber: normalizedPhone }, { email: normalizedEmail }] },
    });
    if (exists) return res.status(409).json({ message: 'Phone number or email already registered.' });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        fullName: fullName.trim(),
        phoneNumber: normalizedPhone,
        email: normalizedEmail,
        password: hashedPassword,
        role: 'SUPER_ADMIN',
      },
    });

    res.status(201).json({
      message: 'SUPER_ADMIN registered successfully!',
      token: createToken(user),
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        phoneNumber: user.phoneNumber,
        role: user.role,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

const register = async (req, res) => {
  try {
    const {
      fullName,
      phoneNumber,
      email,
      houseNumber,
      estateCode,
      estateId,
      estateName,
      password,
      role,
    } = req.body;

    const normalizedPhone = normalizePhone(phoneNumber);
    const normalizedEmail = email.trim().toLowerCase();
    const targetRole = role === 'ADMIN' ? 'ADMIN' : 'RESIDENT';

    const existingPhone = await prisma.user.findUnique({ where: { phoneNumber: normalizedPhone } });
    if (existingPhone) return res.status(409).json({ message: 'Phone number already registered.' });

    const existingEmail = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingEmail) return res.status(409).json({ message: 'Email address already registered.' });

    let targetEstate = null;
    let houseId = null;

    if (targetRole === 'ADMIN') {
      if (!estateCode || !estateCode.trim()) {
        return res.status(400).json({ message: 'Secret Estate Code is required. Contact Super Admin.' });
      }
      targetEstate = await prisma.estate.findUnique({
        where: { estateCode: estateCode.trim().toUpperCase() },
      });
      if (!targetEstate) {
        return res.status(404).json({ message: 'Invalid Estate Code. Contact Super Admin.' });
      }
    } else {
      if ((!estateName || !estateName.trim()) && (!estateId || !estateId.trim())) {
        return res.status(400).json({ message: 'Please select your estate from the dropdown.' });
      }
      if (!houseNumber || !houseNumber.trim()) {
        return res.status(400).json({ message: 'House number is required for resident registration.' });
      }

      targetEstate = estateId
        ? await prisma.estate.findUnique({ where: { id: estateId.trim() } })
        : await prisma.estate.findFirst({
            where: { name: { equals: estateName.trim(), mode: 'insensitive' }, isActive: true },
          });

      if (!targetEstate || !targetEstate.isActive) {
        return res.status(404).json({ message: 'Selected estate was not found or is inactive.' });
      }

      const house = await prisma.house.findUnique({
        where: {
          estateId_houseNumber: {
            estateId: targetEstate.id,
            houseNumber: houseNumber.trim(),
          },
        },
        include: { residents: { where: { isActive: true } } },
      });

      if (!house) {
        return res.status(404).json({
          message: 'House number is not registered in ' + targetEstate.name + '. Please contact Estate Admin.',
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
        email: normalizedEmail,
        password: hashedPassword,
        role: targetRole,
        estateId: targetEstate.id,
        houseId,
      },
      include: { house: true, estate: true },
    });

    res.status(201).json({
      message: user.role + ' registered successfully!',
      token: createToken(user),
      estate: {
        id: user.estate.id,
        name: user.estate.name,
        ...(user.role === 'ADMIN' && { estateCode: user.estate.estateCode }),
      },
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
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
      where: {
        OR: [
          { email: identifier.toLowerCase() },
          { phoneNumber: normalizedPhone },
          { username: identifier },
        ],
      },
      include: { house: true, estate: true },
    });

    if (!user || !user.password) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: 'Account is deactivated. Contact Management.' });
    }
    if (user.estate && !user.estate.isActive && user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ message: 'This estate is currently suspended.' });
    }

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    res.json({
      message: 'Login successful!',
      token: createToken(user),
      mustResetPassword: user.mustResetPassword,
      estate: user.estate
        ? {
            id: user.estate.id,
            name: user.estate.name,
            ...(user.role === 'ADMIN' && { estateCode: user.estate.estateCode }),
          }
        : null,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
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
    const email = req.body.email?.trim().toLowerCase();
    if (!email) return res.status(400).json({ message: 'Email address is required.' });

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(404).json({ message: 'No account found with this email address.' });

    const otpCode = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await prisma.otpCode.create({ data: { email: user.email, code: otpCode, expiresAt } });

    const resetToken = jwt.sign(
      { userId: user.id, email: user.email, purpose: 'PASSWORD_RESET' },
      process.env.JWT_SECRET,
      { expiresIn: '10m' }
    );

    const emailStatus = await sendResetPasswordEmail(user.email, resetToken, otpCode);

    res.json({
      message: 'Password reset link and 6-digit code sent to ' + user.email + '.',
      emailStatus,
      token: resetToken,
      otpCode,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};



export const verifyOtp = async (req, res) => {
  try {
    const token = req.body.token || req.params.token;
    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded.purpose !== 'PASSWORD_RESET') {
        return res.status(400).json({ message: 'Invalid reset token.' });
      }
      return res.json({ message: 'Reset link verified.' });
    }

    const email = req.body.email?.trim().toLowerCase();
    const otpCode = req.body.otpCode?.toString().trim();
    if (!email || !otpCode) {
      return res.status(400).json({ message: 'Provide either token OR email and 6-digit otpCode.' });
    }

    const record = await prisma.otpCode.findFirst({
      where: { email, code: otpCode, used: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return res.status(400).json({ message: 'Invalid or expired OTP code.' });

    res.json({ message: 'OTP code verified.' });
  } catch (_error) {
    res.status(400).json({ message: 'Invalid or expired reset link or OTP code.' });
  }
};

export const resetPassword = async (req, res) => {
  try {
    const token = req.body.token || req.params.token;
    const { email, otpCode, newPassword } = req.body;
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Web flow: Reset via link token
    if (token) {
      let decoded;
      try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
      } catch (_err) {
        return res.status(400).json({ message: 'Invalid or expired password reset link.' });
      }
      if (decoded.purpose !== 'PASSWORD_RESET') {
        return res.status(400).json({ message: 'Invalid reset token.' });
      }

      await prisma.user.update({
        where: { id: decoded.userId },
        data: { password: hashedPassword, mustResetPassword: false },
      });

      return res.json({ message: 'Password reset successful!' });
    }
// Mobile flow: Reset via email + 6-digit otpCode
    const normalizedEmail = email?.trim().toLowerCase();
    if (!normalizedEmail || !otpCode) {
      return res.status(400).json({ message: 'Provide either reset link token OR email + otpCode.' });
    }

    const record = await prisma.otpCode.findFirst({
      where: { email: normalizedEmail, code: otpCode.toString().trim(), used: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    if (!record) return res.status(400).json({ message: 'Invalid or expired OTP code.' });

    await prisma.$transaction([
      prisma.user.update({
        where: { email: normalizedEmail },
        data: { password: hashedPassword, mustResetPassword: false },
      }),
      prisma.otpCode.update({ where: { id: record.id }, data: { used: true } }),
    ]);

    res.json({ message: 'Password reset successful!' });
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

export const updateProfile = async (req, res) => {
  try {
    const { fullName, phoneNumber, email } = req.body;
    const data = {};

    if (fullName && fullName.trim()) {
      data.fullName = fullName.trim();
    }

    if (phoneNumber && phoneNumber.trim()) {
      const normalizedPhone = normalizePhone(phoneNumber);
      const existingPhone = await prisma.user.findFirst({
        where: { phoneNumber: normalizedPhone, id: { not: req.user.id } },
      });
      if (existingPhone) {
        return res.status(409).json({ message: 'Phone number is already in use.' });
      }
      data.phoneNumber = normalizedPhone;
    }

    if (email && email.trim()) {
      const normalizedEmail = email.trim().toLowerCase();
      const existingEmail = await prisma.user.findFirst({
        where: { email: normalizedEmail, id: { not: req.user.id } },
      });
      if (existingEmail) {
        return res.status(409).json({ message: 'Email address is already in use.' });
      }
      data.email = normalizedEmail;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ message: 'Provide at least one field (fullName, phoneNumber, or email) to update.' });
    }

    const updatedUser = await prisma.user.update({
      where: { id: req.user.id },
      data,
      select: {
        id: true,
        fullName: true,
        email: true,
        phoneNumber: true,
        role: true,
        estateId: true,
        houseId: true,
      },
    });

    res.json({
      message: 'Profile updated successfully.',
      user: updatedUser,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
