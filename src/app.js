import cors from "cors";
import express from "express";
import { createRequire } from "node:module";
import { env } from "./config/env.js";
import prisma from "./config/db.js";
import adminRoutes from "./routes/adminRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import guardRoutes from "./routes/guardRoutes.js";
import residentRoutes from "./routes/residentRoutes.js";
import superAdminRoutes from "./routes/superAdminRoutes.js";
import { ApiError, errorHandler } from "./utils/errors.js";

const require = createRequire(import.meta.url);

const app = express();

try {
  const helmet = require("helmet");
  app.use((helmet.default || helmet)());
} catch {
  // Optional dependency not installed yet.
}

app.use(cors({ origin: env.clientUrl, credentials: true }));
app.use(express.json({ limit: "1mb" }));

try {
  const swaggerUi = require("swagger-ui-express");
  const { specs } = await import("./config/swagger.js");
  app.use("/api-docs", (swaggerUi.default || swaggerUi).serve, (swaggerUi.default || swaggerUi).setup(specs));
} catch {
  // Optional docs dependency not installed yet.
}

app.get("/", (_req, res) => {
  res.json({ status: "ok", message: "Estate Visitor Access Management API is running" });
});

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ success: true, data: { status: "ok", database: "connected" } });
  } catch (error) {
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: error.message } });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/guard", guardRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/residents", residentRoutes);
app.use("/api/super-admin", superAdminRoutes);

app.use((_req, _res, next) => {
  next(new ApiError(404, "NOT_FOUND", "Endpoint not found."));
});

app.use(errorHandler);

export default app;

