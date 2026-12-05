import jwt from "jsonwebtoken";
import prisma from "../config/db.js";
import { env } from "../config/env.js";
import { ApiError, asyncHandler } from "../utils/errors.js";

export function verifyToken(token) {
  try {
    return jwt.verify(token, env.jwtSecret);
  } catch {
    throw new ApiError(401, "UNAUTHORIZED", "Invalid or expired token.");
  }
}

export const protect = asyncHandler(async (req, _res, next) => {
  const authorization = req.headers.authorization || "";
  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new ApiError(401, "UNAUTHORIZED", "Bearer token is required.");
  }

  const payload = verifyToken(token);
  const userId = payload.sub || payload.id;

  if (!userId) {
    throw new ApiError(401, "UNAUTHORIZED", "Token has no subject.");
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      estateId: true,
      houseId: true,
      fullName: true,
      phoneNumber: true,
      email: true,
      role: true,
      isActive: true,
      estate: { select: { isActive: true } },
    },
  });

  if (!user || !user.isActive) {
    throw new ApiError(401, "UNAUTHORIZED", "User is inactive or no longer exists.");
  }

  if (user.estate && !user.estate.isActive && user.role !== "SUPER_ADMIN") {
    throw new ApiError(403, "FORBIDDEN", "This estate subscription is currently suspended.");
  }

  req.user = user;
  req.tokenPayload = payload;
  next();
});

export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    throw new ApiError(403, "FORBIDDEN", "You do not have access to this resource.");
  }

  next();
};

// Backward-compatible alias for routes merged from main.
export const authorize = requireRole;
