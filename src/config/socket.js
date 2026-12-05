import { Server } from "socket.io";
import { env } from "./env.js";
import { verifyToken } from "../middleware/authMiddleware.js";

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: true },
  });

  io.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.split(" ")[1];
      const payload = verifyToken(token);

      socket.data.userId = payload.sub || payload.id;
      socket.data.estateId = payload.estateId;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    if (socket.data.userId) socket.join(`user:${socket.data.userId}`);
    if (socket.data.estateId) socket.join(`estate:${socket.data.estateId}`);
  });

  return io;
}

export function emitToUser(io, userId, event, payload) {
  if (io && userId) io.to(`user:${userId}`).emit(event, payload);
}
