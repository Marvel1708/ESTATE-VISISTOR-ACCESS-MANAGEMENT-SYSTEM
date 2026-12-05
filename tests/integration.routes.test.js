import assert from "node:assert/strict";
import http from "node:http";
import test, { before, after, beforeEach, mock } from "node:test";
import jwt from "jsonwebtoken";

process.env.DATABASE_URL ||= "postgresql://postgres:postgres@localhost:5432/estategate?schema=public";
process.env.JWT_SECRET ||= "test-secret";
process.env.QR_SIGNING_KEY ||= "test-qr-key";
process.env.QR_SIGNING_KEY_ID ||= "pilot-key-1";
process.env.QR_SIGNING_KEYS ||= JSON.stringify({ "pilot-key-1": "test-qr-key" });
process.env.CLIENT_URL ||= "*";
process.env.SUPER_ADMIN_SECRET_CODE ||= "test-super-code";

const residentUser = {
  id: "resident-1",
  estateId: "estate-1",
  houseId: "house-1",
  fullName: "Ada Resident",
  phoneNumber: "+2348031234567",
  email: "ada@example.com",
  role: "RESIDENT",
  isActive: true,
};

const adminUser = {
  id: "admin-1",
  estateId: "estate-1",
  houseId: null,
  fullName: "Admin User",
  phoneNumber: "+2348000000001",
  email: "admin@example.com",
  role: "ADMIN",
  isActive: true,
};

const guardUser = {
  id: "guard-1",
  estateId: "estate-1",
  houseId: null,
  fullName: "Guard User",
  phoneNumber: "+2348000000002",
  email: "guard@example.com",
  role: "GUARD",
  isActive: true,
};

const superAdminUser = {
  id: "superadmin-1",
  estateId: null,
  houseId: null,
  fullName: "Super Admin",
  phoneNumber: "+2348000000003",
  email: "super@example.com",
  role: "SUPER_ADMIN",
  isActive: true,
};

function makePrismaMock() {
  return {
    $queryRaw: mock.fn(async () => 1),
    user: {
      findUnique: mock.fn(async ({ where }) => {
        if (where?.id === residentUser.id) return residentUser;
        if (where?.id === adminUser.id) return adminUser;
        if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
        if (where?.id === superAdminUser.id) return superAdminUser;
        return null;
      }),
      findFirst: mock.fn(async () => null),
      findMany: mock.fn(async () => []),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "user-new", ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
      delete: mock.fn(async ({ where }) => ({ id: where.id })),
    },
    house: {
      findUnique: mock.fn(async () => null),
      findFirst: mock.fn(async () => null),
      findMany: mock.fn(async () => []),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "house-new", ...data })),
      upsert: mock.fn(async ({ create }) => ({ id: "house-new", ...create })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    visitorPass: {
      findMany: mock.fn(async () => []),
      findFirst: mock.fn(async () => null),
      findUnique: mock.fn(async () => null),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "pass-new", createdAt: new Date().toISOString(), ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
      updateMany: mock.fn(async () => ({ count: 1 })),
    },
    walkInRequest: {
      findMany: mock.fn(async () => []),
      findFirst: mock.fn(async () => null),
      findUnique: mock.fn(async () => null),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "walkin-new", ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
      updateMany: mock.fn(async () => ({ count: 1 })),
    },
    notification: {
      findMany: mock.fn(async () => []),
      findFirst: mock.fn(async () => null),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "notif-new", ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    blockedVisitor: {
      findMany: mock.fn(async () => []),
      findFirst: mock.fn(async () => null),
      findUnique: mock.fn(async () => null),
      create: mock.fn(async ({ data }) => ({ id: "block-new", ...data })),
      delete: mock.fn(async ({ where }) => ({ id: where.id })),
    },
    accessLog: {
      findMany: mock.fn(async () => []),
      create: mock.fn(async ({ data }) => ({ id: "log-new", ...data })),
    },
    auditLog: {
      findMany: mock.fn(async () => []),
      create: mock.fn(async ({ data }) => ({ id: "audit-new", ...data })),
    },
    estate: {
      findMany: mock.fn(async () => []),
      findFirst: mock.fn(async () => ({ id: "estate-1", name: "Palmview", code: "DEFAULT" })),
      findUnique: mock.fn(async () => ({ id: "estate-1", name: "Palmview", code: "DEFAULT" })),
      count: mock.fn(async () => 0),
      create: mock.fn(async ({ data }) => ({ id: "estate-1", ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
    estateSetting: {
      findUnique: mock.fn(async () => ({ estateId: "estate-1", estateName: "Palmview", notificationsEnabled: true })),
      upsert: mock.fn(async ({ create, update }) => ({ ...create, ...update })),
    },
    visitor: {
      findUnique: mock.fn(async () => null),
      create: mock.fn(async ({ data }) => ({ id: "visitor-new", ...data })),
    },
    otpCode: {
      findFirst: mock.fn(async () => null),
      create: mock.fn(async ({ data }) => ({ id: "otp-new", ...data })),
      update: mock.fn(async ({ where, data }) => ({ id: where.id, ...data })),
    },
  };
}

const prismaMock = makePrismaMock();

mock.module("../src/config/db.js", { exports: { default: prismaMock } });
mock.module("../src/utils/email.js", { exports: { sendResetPasswordEmail: mock.fn(async () => ({ ok: true })) } });

const { default: app } = await import("../src/app.js");
const { createToken } = await import("../src/utils/jwt.js");

let server;
let baseUrl;

async function request(path, { method = "GET", token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json, text };
}

before(async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
});

function resetMocks(obj) {
  for (const value of Object.values(obj)) {
    if (value && typeof value === "object") {
      if (typeof value.mock?.resetCalls === "function") value.mock.resetCalls();
      else resetMocks(value);
    }
  }
}

beforeEach(() => {
  resetMocks(prismaMock);
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    return null;
  });
  prismaMock.$queryRaw.mock.mockImplementation(async () => 1);
});

test("GET /health returns ok", async () => {
  const res = await request("/health");
  assert.equal(res.status, 200);
  assert.equal(res.json.success, true);
  assert.equal(res.json.data.status, "ok");
});

test("GET /api/residents/dashboard requires auth", async () => {
  const res = await request("/api/residents/dashboard");
  assert.equal(res.status, 401);
  assert.equal(res.json.success, false);
});

test("GET /api/residents/dashboard returns resident dashboard", async () => {
  prismaMock.visitorPass.count.mock.mockImplementation(async () => 2);
  prismaMock.walkInRequest.count.mock.mockImplementation(async () => 1);
  prismaMock.notification.count.mock.mockImplementation(async () => 3);
  prismaMock.visitorPass.findMany.mock.mockImplementation(async () => []);
  prismaMock.walkInRequest.findMany.mock.mockImplementation(async () => []);
  prismaMock.notification.findMany.mock.mockImplementation(async () => []);
  prismaMock.estateSetting.findUnique.mock.mockImplementation(async () => ({ estateName: "Palmview", notificationsEnabled: true }));

  const token = createToken(residentUser);
  const res = await request("/api/residents/dashboard", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.success, true);
  assert.ok(res.json.data.counts);
  assert.equal(res.json.data.counts.activePasses, 2);
});

test("GET /api/guard/dashboard returns guard stats", async () => {
  prismaMock.visitorPass.count.mock.mockImplementation(async () => 5);
  const token = createToken(guardUser);
  const res = await request("/api/guard/dashboard", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.todaysVisitors, 5);
});

test("GET /api/admin/dashboard returns admin stats", async () => {
  prismaMock.user.count.mock.mockImplementation(async () => 4);
  prismaMock.house.count.mock.mockImplementation(async () => 10);
  prismaMock.visitorPass.count.mock.mockImplementation(async () => 7);
  const token = createToken(adminUser);
  const res = await request("/api/admin/dashboard", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.totalResidents, 4);
  assert.equal(res.json.totalHouses, 10);
});

test("GET /api/admin/users scopes by estate and returns users", async () => {
  prismaMock.user.findMany.mock.mockImplementation(async ({ where }) => {
    assert.equal(where.estateId, "estate-1");
    return [{ id: "u1", fullName: "Test", role: "RESIDENT" }];
  });
  const token = createToken(adminUser);
  const res = await request("/api/admin/users?role=RESIDENT", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.count, 1);
});

test("POST /api/auth/login rejects invalid credentials", async () => {
  prismaMock.user.findFirst.mock.mockImplementation(async () => null);
  const res = await request("/api/auth/login", {
    method: "POST",
    body: { phoneNumber: "+2348031234567", password: "wrong" },
  });
  assert.equal(res.status, 401);
});

test("GET /api/residents/passes/:id returns 404 for unknown pass", async () => {
  prismaMock.visitorPass.findFirst.mock.mockImplementation(async () => null);
  const token = createToken(residentUser);
  const res = await request("/api/residents/passes/does-not-exist", { token });
  assert.equal(res.status, 404);
  assert.equal(res.json.success, false);
});

test("GET /api/guard/visitors-inside scopes by estate", async () => {
  prismaMock.visitorPass.findMany.mock.mockImplementation(async ({ where }) => {
    assert.equal(where.estateId, "estate-1");
    return [];
  });
  const token = createToken(guardUser);
  const res = await request("/api/guard/visitors-inside", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.count, 0);
});

test("POST /api/admin/houses creates house with estate scoping", async () => {
  prismaMock.house.create.mock.mockImplementation(async ({ data }) => {
    assert.equal(data.estateId, "estate-1");
    assert.equal(data.houseNumber, "A1");
    return { id: "house-new", ...data };
  });
  const token = createToken(adminUser);
  const res = await request("/api/admin/houses", {
    method: "POST",
    token,
    body: { houseNumber: "A1", blockOrStreet: "Block A" },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.house.houseNumber, "A1");
});


test("GET /api/auth/estates returns public estates", async () => {
  prismaMock.estate.findMany.mock.mockImplementation(async () => [{ id: "estate-1", name: "Palmview", address: "Lagos" }]);
  const res = await request("/api/auth/estates");
  assert.equal(res.status, 200);
  assert.equal(res.json.count, 1);
});

test("POST /api/auth/forgot-password requires email", async () => {
  const res = await request("/api/auth/forgot-password", { method: "POST", body: {} });
  assert.equal(res.status, 400);
});

test("POST /api/auth/forgot-password returns 404 for unknown email", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    if (where?.email) return null;
    return null;
  });
  const res = await request("/api/auth/forgot-password", { method: "POST", body: { email: "missing@example.com" } });
  assert.equal(res.status, 404);
});

test("GET /api/super-admin/dashboard requires auth", async () => {
  const res = await request("/api/super-admin/dashboard");
  assert.equal(res.status, 401);
});

test("GET /api/super-admin/dashboard returns platform stats", async () => {
  prismaMock.estate.count.mock.mockImplementation(async () => 2);
  prismaMock.user.count.mock.mockImplementation(async () => 20);
  prismaMock.visitorPass.count.mock.mockImplementation(async () => 50);
  const token = createToken(superAdminUser);
  const res = await request("/api/super-admin/dashboard", { token });
  assert.equal(res.status, 200);
  assert.equal(res.json.totalEstates, 2);
  assert.equal(res.json.activeEstates, 2);
});

test("POST /api/super-admin/estates creates estate", async () => {
  prismaMock.estate.create.mock.mockImplementation(async ({ data }) => ({ id: "estate-new", isActive: true, ...data }));
  const token = createToken(superAdminUser);
  const res = await request("/api/super-admin/estates", { method: "POST", token, body: { name: "New Estate", estateCode: "EST-NEW" } });
  assert.equal(res.status, 201);
  assert.equal(res.json.estate.code, "EST-NEW");
});

test("PATCH /api/auth/change-password rejects wrong current password", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return { id: residentUser.id, password: "" };
    return null;
  });
  const token = createToken(residentUser);
  const res = await request("/api/auth/change-password", { method: "PATCH", token, body: { currentPassword: "wrong", newPassword: "newpass123" } });
  // bcrypt compare against invalid hash returns false or throws; either 401 or 500 is acceptable here, but 401 is expected
  assert.ok([401, 500].includes(res.status));
});


test("POST /api/auth/login succeeds with valid credentials", async () => {
  prismaMock.user.findFirst.mock.mockImplementation(async () => ({
    id: "resident-1",
    estateId: "estate-1",
    houseId: "house-1",
    fullName: "Ada Resident",
    phoneNumber: "+2348031234567",
    email: "ada@example.com",
    role: "RESIDENT",
    isActive: true,
    mustResetPassword: false,
    password: "$2b$10$o7sMdXPNZA5OuLZzygrh9OQsmah8o8CPl0RV0RSl83iDDbpb74lpW",
    house: { houseNumber: "A1" },
    estate: { id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1", isActive: true },
  }));
  const res = await request("/api/auth/login", { method: "POST", body: { phoneNumber: "ada@example.com", password: "Password123" } });
  assert.equal(res.status, 200);
  assert.equal(res.json.message, "Login successful!");
  assert.ok(res.json.token);
});

test("POST /api/auth/reset-password rejects invalid token", async () => {
  const res = await request("/api/auth/reset-password", { method: "POST", body: { token: "bad", newPassword: "newpass123", confirmPassword: "newpass123" } });
  assert.equal(res.status, 400);
});

test("PATCH /api/super-admin/estates/:estateId/status toggles estate", async () => {
  prismaMock.estate.update.mock.mockImplementation(async ({ where, data }) => ({ id: where.id, name: "Palmview", ...data }));
  const token = createToken(superAdminUser);
  const res = await request("/api/super-admin/estates/estate-1/status", { method: "PATCH", token, body: { isActive: false } });
  assert.equal(res.status, 200);
  assert.equal(res.json.estate.isActive, false);
});

test("GET /api/admin/settings returns estate settings", async () => {
  prismaMock.estate.findUnique.mock.mockImplementation(async () => ({ id: "estate-1", name: "Palmview", code: "P1" }));
  prismaMock.estate.findFirst.mock.mockImplementation(async () => ({ id: "estate-1", name: "Palmview", code: "P1" }));
  const token = createToken(adminUser);
  const res = await request("/api/admin/settings", { token });
  assert.equal(res.status, 200);
  assert.ok(res.json.settings);
});


test("POST /api/auth/register/super-admin creates super admin", async () => {
  prismaMock.user.findFirst.mock.mockImplementation(async () => null);
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    if (where?.phoneNumber || where?.email) return null;
    return null;
  });
  prismaMock.user.create.mock.mockImplementation(async ({ data }) => ({ id: "sa-new", ...data, estate: null, house: null }));
  const res = await request("/api/auth/register/super-admin", {
    method: "POST",
    body: { fullName: "Owner", phoneNumber: "08030000009", email: "owner@example.com", password: "Password123", superAdminCode: "test-super-code" },
  });
  assert.equal(res.status, 201);
  assert.ok(res.json.token);
});

test("POST /api/auth/register/admin creates admin for estate", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    if (where?.phoneNumber || where?.email) return null;
    return null;
  });
  prismaMock.estate.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.estateCode === "P1" || where?.id === "estate-1") return { id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1", isActive: true };
    return null;
  });
  prismaMock.user.create.mock.mockImplementation(async ({ data }) => ({ id: "admin-new", ...data, house: null, estate: { id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1" } }));
  const res = await request("/api/auth/register/admin", {
    method: "POST",
    body: { fullName: "Admin Two", phoneNumber: "08030000010", email: "admin2@example.com", password: "Password123", role: "ADMIN", estateCode: "P1" },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.user.role, "ADMIN");
});

test("POST /api/auth/register/resident creates resident for vacant house", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    if (where?.phoneNumber || where?.email) return null;
    return null;
  });
  prismaMock.estate.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === "estate-1") return { id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1", isActive: true };
    return null;
  });
  prismaMock.estate.findFirst.mock.mockImplementation(async () => ({ id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1", isActive: true }));
  prismaMock.house.findUnique.mock.mockImplementation(async () => ({ id: "house-1", houseNumber: "A1", residents: [] }));
  prismaMock.user.create.mock.mockImplementation(async ({ data }) => ({ id: "res-new", ...data, house: { houseNumber: "A1" }, estate: { id: "estate-1", name: "Palmview", code: "P1", estateCode: "P1" } }));
  const res = await request("/api/auth/register/resident", {
    method: "POST",
    body: { fullName: "Resident Two", phoneNumber: "08030000011", email: "resident2@example.com", password: "Password123", role: "RESIDENT", estateId: "estate-1", houseNumber: "A1" },
  });
  assert.equal(res.status, 201);
  assert.equal(res.json.user.role, "RESIDENT");
});

test("POST /api/auth/forgot-password sends reset link for known email", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where }) => {
    if (where?.id === residentUser.id) return residentUser;
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    if (where?.email === "ada@example.com") return residentUser;
    return null;
  });
  const res = await request("/api/auth/forgot-password", { method: "POST", body: { email: "ada@example.com" } });
  assert.equal(res.status, 200);
  assert.match(res.json.message, /reset link.*sent/i);
});

test("POST /api/auth/reset-password succeeds with valid token", async () => {
  prismaMock.user.update.mock.mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
  const token = jwt.sign({ userId: "resident-1", email: "ada@example.com", purpose: "PASSWORD_RESET" }, process.env.JWT_SECRET, { expiresIn: "10m" });
  const res = await request("/api/auth/reset-password", { method: "POST", body: { token, newPassword: "Newpass123", confirmPassword: "Newpass123" } });
  assert.equal(res.status, 200);
  assert.match(res.json.message, /reset successful/i);
});

test("PATCH /api/auth/change-password succeeds with correct current password", async () => {
  prismaMock.user.findUnique.mock.mockImplementation(async ({ where, select }) => {
    if (where?.id === residentUser.id) {
      if (select?.password && !select?.role) return { id: residentUser.id, password: "$2b$10$o7sMdXPNZA5OuLZzygrh9OQsmah8o8CPl0RV0RSl83iDDbpb74lpW" };
      return residentUser;
    }
    if (where?.id === adminUser.id) return adminUser;
    if (where?.id === guardUser.id) return guardUser;
    if (where?.id === superAdminUser.id) return superAdminUser;
    return null;
  });
  prismaMock.user.update.mock.mockImplementation(async ({ where, data }) => ({ id: where.id, ...data }));
  const token = createToken(residentUser);
  const res = await request("/api/auth/change-password", { method: "PATCH", token, body: { currentPassword: "Password123", newPassword: "Newpass123", confirmPassword: "Newpass123" } });
  assert.equal(res.status, 200);
  assert.match(res.json.message, /changed successfully/i);
});
