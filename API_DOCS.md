# Estate Visitor Access Management System — API Documentation
**Base URL:** `http://localhost:5000`
**Swagger Interactive UI:** `http://localhost:5000/api-docs`
**Auth Header (Protected Routes):** `Authorization: Bearer <JWT_TOKEN>`

---

## 0. System & Health Check

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/` | Public | Checks if Express server is running |
| `GET` | `/health` | Public | Checks PostgreSQL Neon database connection |

---

## 1. Authentication (`/api/auth`)

| Method | Endpoint | Access | Request Body (JSON) |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register/resident` | Public | `{ "fullName", "phoneNumber", "houseNumber", "password" }` |
| `POST` | `/api/auth/register/admin` | Public | `{ "fullName", "phoneNumber", "password", "adminCode" }` |
| `POST` | `/api/auth/login` | Public | `{ "phoneNumber", "password" }` *(Accepts phone OR guard `username`)* |
| `POST` | `/api/auth/otp/send` | Public | `{ "phoneNumber" }` |
| `POST` | `/api/auth/otp/verify` | Public | `{ "phoneNumber", "otpCode" }` |
| `POST` | `/api/auth/reset-password` | Public | `{ "phoneNumber", "otpCode", "newPassword" }` |
| `PATCH` | `/api/auth/change-password` | Logged-in | `{ "currentPassword", "newPassword" }` |

---

## 2. Security Guard (`/api/guard`) — *Role: `GUARD` or `ADMIN`*

| Method | Endpoint | Request Body / Query |
| :--- | :--- | :--- |
| `GET` | `/api/guard/dashboard` | None (6 KPIs: Today, Expected, Awaiting Approval, Inside, Exit Requests, Exits) |
| `GET` | `/api/guard/profile` | None (Officer name, `staffId`, `assignedGate`, `dutyShift`) |
| `POST` | `/api/guard/verify-pass` | `{ "qrToken" }` OR `{ "passCode" }` |
| `POST` | `/api/guard/request-permission/:passId` | None *(Sends arrival approval prompt to Resident)* |
| `POST` | `/api/guard/confirm-entry` | `{ "passId", "gateName?" }` *(Requires `APPROVED` status)* |
| `POST` | `/api/guard/verify-exit` | `{ "exitQrToken" }` OR `{ "exitPassCode" }` |
| `POST` | `/api/guard/confirm-signout` | `{ "passId", "gateName?" }` *(Logs exit & invalidates exit token)* |
| `GET` | `/api/guard/visitors-inside` | None (Includes live `durationMinutes` inside estate) |
| `POST` | `/api/guard/walk-ins` | `{ "visitorName", "visitorPhone", "purpose", "houseNumber" }` |
| `GET` | `/api/guard/visitor-history` | Optional queries: `?name=&phone=&house=&status=&date=` |

---

## 3. Resident (`/api/resident`) — *Role: `RESIDENT` or `ADMIN` (Teammate Module)*

| Method | Endpoint | Request Body / Query |
| :--- | :--- | :--- |
| `GET` | `/api/resident/dashboard` | None (5 KPIs: Today, Expected, Visiting, Pending, Completed) |
| `GET` | `/api/resident/rules` | None |
| `GET` | `/api/resident/profile` | None |
| `PATCH` | `/api/resident/profile` | `{ "fullName?", "email?", "notifySms?", "notifyPush?" }` |
| `POST` | `/api/resident/passes` | `{ "visitorName", "visitorPhone", "purpose", "visitDateTime", "additionalInfo?" }` |
| `GET` | `/api/resident/passes` | Optional query: `?status=ACTIVE\|PENDING\|APPROVED\|INSIDE\|EXIT_REQUESTED\|EXITED\|REJECTED` |
| `PATCH` | `/api/resident/passes/:id/window` | `{ "validFrom", "validTo" }` |
| `PATCH` | `/api/resident/passes/:id/cancel` | None |
| `PATCH` | `/api/resident/passes/:id/decision` | `{ "decision": "APPROVE" \| "REJECT" }` |
| `POST` | `/api/resident/passes/:id/request-checkout` | None *(Generates one-time `exitPassCode` & `exitQrToken`)* |
| `PATCH` | `/api/resident/passes/:id/acknowledge` | None *(Clicks **DONE** on exit notification)* |
| `POST` | `/api/resident/domestic-staff` | `{ "staffName", "staffPhone", "staffRole", "validFrom?", "validTo?" }` |
| `GET` | `/api/resident/domestic-staff` | None |
| `GET` | `/api/resident/blocked-visitors` | None |
| `POST` | `/api/resident/blocked-visitors` | `{ "fullName", "phoneNumber", "reason?" }` |
| `DELETE` | `/api/resident/blocked-visitors/:id` | None |

---

## 4. Estate Admin (`/api/admin`) — *Role: `ADMIN` (Teammate Module)*

| Method | Endpoint | Request Body / Query |
| :--- | :--- | :--- |
| `GET` | `/api/admin/dashboard` | None (8 KPIs: Residents, Houses, Officers, Today, Inside, Completed, Pending, Rejected) |
| `GET` | `/api/admin/users` | Optional queries: `?role=RESIDENT\|GUARD\|ADMIN&search=` |
| `POST` | `/api/admin/residents` | `{ "fullName", "phoneNumber", "houseNumber?", "email?", "password?" }` |
| `POST` | `/api/admin/guards` | `{ "fullName", "phoneNumber", "username?", "staffId?", "dutyShift?", "assignedGate?", "password?" }` |
| `PATCH` | `/api/admin/users/:userId` | `{ "fullName?", "username?", "staffId?", "dutyShift?", "assignedGate?" }` |
| `PATCH` | `/api/admin/users/:userId/house` | `{ "houseNumber" }` |
| `PATCH` | `/api/admin/users/:userId/status` | `{ "isActive": true \| false }` |
| `POST` | `/api/admin/users/:userId/reset-password` | `{ "newPassword?", "forceChangeOnLogin?" }` |
| `DELETE` | `/api/admin/users/:userId` | None |
| `GET` | `/api/admin/houses` | None (Returns `OCCUPIED` / `VACANT` status & attached residents) |
| `POST` | `/api/admin/houses` | `{ "houseNumber", "blockOrStreet?", "description?" }` |
| `PATCH` | `/api/admin/houses/:houseId` | `{ "houseNumber?", "blockOrStreet?", "description?" }` |
| `GET` | `/api/admin/visitors` | Optional queries: `?status=&house=&residentId=&search=` |
| `PATCH` | `/api/admin/passes/:id/cancel` | None |
| `GET` | `/api/admin/visit-history` | Optional queries: `?from=&to=&house=&phone=&name=&action=` |
| `GET` | `/api/admin/visit-history/export` | Downloads `.csv` report |
| `GET` | `/api/admin/reports` | Query: `?period=daily\|weekly\|monthly` |
| `GET` | `/api/admin/audit-logs` | None |
| `GET` | `/api/admin/blocked-visitors` | None |
| `POST` | `/api/admin/blocked-visitors` | `{ "fullName", "phoneNumber", "reason?" }` |
| `DELETE` | `/api/admin/blocked-visitors/:id` | None |
| `GET` | `/api/admin/settings` | None |
| `PUT` | `/api/admin/settings` | `{ "estateName?", "passExpiryHours?", "requireResidentApprovalAtGate?", "estateRules?" }` |


