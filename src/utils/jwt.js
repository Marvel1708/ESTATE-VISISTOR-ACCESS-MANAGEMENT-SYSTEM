import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET || 'estate_access_capstone_secret_2026';

export const createToken = (user) =>
  jwt.sign(
    { id: user.id, role: user.role, estateId: user.estateId, houseId: user.houseId },
    SECRET,
    { expiresIn: '7d' }
  );

export const signQrToken = (payload, expiresIn = '6h') =>
  jwt.sign(payload, SECRET, { expiresIn });

export const verifyQrToken = (token) => jwt.verify(token, SECRET);

