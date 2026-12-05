import http from "node:http";
import app from "./app.js";
import { env } from "./config/env.js";
import { initSocket } from "./config/socket.js";
import { startWalkInScheduler } from "./utils/walkInScheduler.js";

const server = http.createServer(app);
const io = initSocket(server);

app.set("io", io);
const stopWalkInScheduler = startWalkInScheduler(io);

server.listen(env.port, () => {
  console.log(`EstateGate API listening on port ${env.port}`);
});

const shutdown = () => {
  stopWalkInScheduler();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
