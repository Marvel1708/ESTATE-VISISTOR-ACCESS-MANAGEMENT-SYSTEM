# Multi-Estate Visitor Access Management SaaS API

A production-ready multi-tenant Node.js, Express, Prisma, and PostgreSQL (Neon) backend for residential estate visitor access control, QR/pass verification, real-time notifications, and security audit logging.

## Live Deployment & Documentation
- **Base API URL:** `https://onrender.com`
- **Interactive Swagger Docs:** `https://onrender.com`
- **Health Check:** `https://onrender.com`

---

## Key Features
- **Multi-Estate Tenant Isolation:** Platform `SUPER_ADMIN` onboarding (`estateCode` generation) with strict `estateId` isolation across houses, residents, guards, passes, logs, and blocklists.
- **Role-Based Access Control (RBAC):**
  - `SUPER_ADMIN`: Platform-wide estate onboarding, activation/suspension, and global metrics.
  - `ADMIN` (Estate Admin): House setup (`VACANT`/`OCCUPIED`), guard & resident management, estate-wide visitor blocklists, and CSV access reports.
  - `RESIDENT`: Visitor pass creation (6-character `passCode` + signed `qrToken`), validity window editing, pass cancellation, exit pass generation, pass reminders, walk-in approvals, and house-level blocklists.
  - `GUARD`: QR/pass verification, gate entry permission requests, entry confirmation, exit verification/sign-out, and walk-in visitor logging.
- **In-App Notification Bell & Meta WhatsApp Cloud API:**
  - Persistent `Notification` feed (`/api/notifications`) with `unreadCount` badge counter and one-tap **Confirm (`APPROVE`) / Decline (`DECLINE`)** actions (`POST /api/notifications/:id/respond`).
  - Automatic WhatsApp delivery (including interactive Confirm/Decline buttons) via Meta WhatsApp Cloud API.
  - Lightweight 30-second background walk-in reminder & auto-expiry scheduler (`src/utils/walkInScheduler.js`).
- **Dual Password Reset (Web + Mobile):** Sends both a clickable JWT reset link (Web) and a 6-digit database OTP code (Mobile) via Gmail SMTP (`nodemailer`).

---

## Tech Stack
- **Runtime:** Node.js (ES Modules) & Express
- **Database & ORM:** PostgreSQL (Neon) + Prisma ORM (`@prisma/client`)
- **Authentication:** JWT (`jsonwebtoken`) & `bcryptjs`
- **Notifications & Email:** Meta WhatsApp Cloud API (`fetch`) + `nodemailer` (Gmail SMTP)
- **API Docs:** Swagger UI (`swagger-jsdoc` + `swagger-ui-express`)

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure `.env`:**
   ```env
   PORT=5000
   DATABASE_URL="postgresql://USER:PASSWORD@HOST/DB_NAME?sslmode=require"
   JWT_SECRET="your_jwt_secret"
   SUPER_ADMIN_SECRET_CODE="ESTATE_ADMIN_2026"
   FRONTEND_URL="http://localhost:3000"

   # Gmail SMTP (Forgot Password / 6-Digit OTP)
   EMAIL_HOST="https://gmail.com"
   EMAIL_PORT=465
   EMAIL_USER="your_email@gmail.com"
   EMAIL_PASS="your_gmail_app_password"

   
   

3. **Sync database schema & generate Prisma Client:**
   ```bash
   npx prisma db push
   npx prisma generate
   ```

4. **Run development server:**
   ```bash
   npm run dev
   ```

---

## Core API Route Groups
- `/api/auth` — Registration (Super Admin, Estate Admin, Resident), Login, Estate Directory (`GET /api/auth/estates`), Password Change, and Forgot/OTP/Reset Password
- `/api/super-admin` — Estate creation, status toggle, and platform stats
- `/api/admin` — Estate dashboard, houses, guards, residents, visitor logs, CSV export, and estate blocklist
- `/api/residents` & `/api/resident` — Resident dashboard, visitor passes, exit passes, reminders, walk-in approvals, and house blocklist
- `/api/guard` — Guard dashboard, pass/QR verification, entry/exit logging, walk-in logging, and gate reminders
- `/api/notifications` — In-App Notification Bell feed, unread count, Confirm/Decline visitor actions, and WhatsApp webhook

