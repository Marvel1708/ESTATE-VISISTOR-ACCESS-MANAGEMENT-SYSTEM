# Multi-Estate Visitor Access Management SaaS — Complete API Reference

- **Live Base URL:** `https://onrender.com`
- **Interactive Swagger UI:** `https://onrender.com`
- **Authentication Header:** `Authorization: Bearer <JWT_TOKEN>`

---

## 1. Authentication & Account Setup (`/api/auth`)

| Method | Endpoint | Auth | Body / Query | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/estates` | Public | — | Dropdown list of active estates (`name`) for Resident sign-up |
| `POST` | `/api/auth/register/super-admin` | Public | `{ fullName, phoneNumber, email, password, superAdminCode }` | Register Platform Super Admin |
| `POST` | `/api/auth/register/admin` | Public | `{ fullName, phoneNumber, email, estateCode, password }` | Register Estate Admin using Super Admin's `estateCode` |
| `POST` | `/api/auth/register/resident` | Public | `{ fullName, phoneNumber, email, estateName, houseNumber, password }` | Self-register Resident into a valid estate & house |
| `POST` | `/api/auth/login` | Public | `{ phoneNumber, password }` *(accepts Email, Phone, or Guard Username)* | Login & receive `{ token, mustResetPassword, estate, user }` |
| `GET` | `/api/auth/me` | Bearer | — | Get logged-in user profile & estate info |
| `PATCH` | `/api/auth/change-password` | Bearer | `{ currentPassword, newPassword, confirmPassword }` | Change password & clear `mustResetPassword: true` |
| `POST` | `/api/auth/forgot-password` | Public | `{ email }` | Sends Web reset link + 6-digit Mobile OTP via Gmail |
| `POST` | `/api/auth/otp/verify` | Public | `{ email, otpCode }` OR `{ token }` | Verify 6-digit OTP or Web reset token before password reset |
| `POST` | `/api/auth/reset-password` | Public | `{ email, otpCode, newPassword, confirmPassword }` OR `{ token, newPassword, confirmPassword }` | Reset password using verified OTP or JWT link |

---

## 2. Platform Super Admin (`/api/super-admin`) — Role: `SUPER_ADMIN`

| Method | Endpoint | Body | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/super-admin/estates` | `{ name, address }` | Onboard a new estate & generate unique `estateCode` (`EST-XXXXXX`) |
| `GET` | `/api/super-admin/estates` | — | List all onboarded estates with house/user/pass counts |
| `PATCH` | `/api/super-admin/estates/:id/toggle-status` | — | Activate or suspend an estate |
| `GET` | `/api/super-admin/stats` | — | Global platform metrics across all estates |

---

## 3. Estate Admin (`/api/admin`) — Role: `ADMIN`

| Method | Endpoint | Body / Query | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/dashboard` | — | Estate overview counts (houses, residents, guards, active visitors, logs) |
| `GET` | `/api/admin/houses` | — | List all houses in the estate (`VACANT` / `OCCUPIED` + resident info) |
| `POST` | `/api/admin/houses` | `{ houseNumber, blockOrStreet, description }` | Create a house unit in the estate |
| `POST` | `/api/admin/guards` | `{ fullName, phoneNumber, email, username, staffId, dutyShift, assignedGate, password }` | Create a Security Guard account (`mustResetPassword: true`) |
| `POST` | `/api/admin/residents` | `{ fullName, phoneNumber, email, houseNumber, password }` | Create a Resident account directly (`mustResetPassword: true`) |
| `GET` | `/api/admin/users` | `?role=GUARD` or `?role=RESIDENT` | List/filter all users in the estate |
| `PATCH` | `/api/admin/users/:id/toggle-status` | — | Activate or deactivate a user in the estate |
| `GET` | `/api/admin/logs` | `?status=&date=` | View estate-wide visitor passes and entry/exit logs |
| `GET` | `/api/admin/reports/export` | — | Download CSV visitor access report |
| `GET` | `/api/admin/blocklist` | — | List estate-wide blocked visitors |
| `POST` | `/api/admin/blocklist` | `{ fullName, phoneNumber, reason }` | Block a visitor across the entire estate |
| `DELETE` | `/api/admin/blocklist/:id` | — | Remove visitor from estate-wide blocklist |

---

## 4. Resident Module (`/api/residents` & `/api/resident`) — Role: `RESIDENT`

| Method | Endpoint | Body / Query | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/residents/dashboard` | — | Counts (`activePasses`, `insideNow`, `completedVisits`, `pendingWalkIns`, `unreadNotifications`), recent passes, house & estate info |
| `GET` | `/api/residents/passes` | `?status=ACTIVE` | List all passes created by the resident |
| `POST` | `/api/residents/passes` | `{ visitorName, visitorPhone, purpose, additionalInfo, expectedAt, validFrom, validTo }` | Generate a single-use visitor pass (`passCode` + signed `qrToken`) |
| `GET` | `/api/residents/passes/:id` | — | View single pass details and entry/exit access logs |
| `PATCH` | `/api/residents/passes/:id` | `{ validFrom, validTo }` | Edit validity window before use |
| `PATCH` | `/api/residents/passes/:id/cancel` | — | Cancel an unused pass |
| `POST` | `/api/residents/passes/:id/request-exit` | — | Generate `exitPassCode` & `exitQrToken` for a visitor currently `INSIDE` |
| `POST` | `/api/residents/passes/:id/remind` | `{ reminderTime, note }` | Create & send a visitor pass reminder notification |
| `GET` | `/api/residents/walk-in-requests` | — | List pending visitor arrival / walk-in requests |
| `POST` | `/api/residents/walk-in-requests/:id/approve` | — | Approve pending visitor entry (`status -> APPROVED`) |
| `POST` | `/api/residents/walk-in-requests/:id/reject` | — | Decline pending visitor entry (`status -> REJECTED`) |
| `GET` | `/api/residents/notifications` | — | Alias for resident's notification inbox |
| `PATCH` | `/api/residents/notifications/:id/read` | — | Mark a single notification as read |
| `GET` | `/api/residents/visitors/block` | — | List visitors blocked for the resident's house |
| `POST` | `/api/residents/visitors/block` | `{ fullName, phoneNumber, reason }` | Block a visitor from the resident's house |
| `DELETE` | `/api/residents/visitors/block/:id` | — | Unblock a visitor from the resident's house |

---

## 5. Security Guard (`/api/guard`) — Role: `GUARD`

| Method | Endpoint | Body / Query | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/guard/dashboard` | — | Gate metrics (`todaysVisitors`, `expectedVisitors`, `awaitingApproval`, `currentlyInside`, `exitRequests`, `completedExits`) |
| `POST` | `/api/guard/verify-pass` | `{ passCode }` OR `{ qrToken }` | Validate visitor pass/QR, check blocklists, duplicate entries & expiry |
| `POST` | `/api/guard/request-permission/:passId` | — | Notify host resident (`VISITOR_ARRIVAL`) via In-App Bell + WhatsApp with Confirm/Decline buttons |
| `POST` | `/api/guard/confirm-entry` | `{ passId, gateName }` | Admit approved visitor (`status -> INSIDE`) & notify resident |
| `POST` | `/api/guard/walk-ins` | `{ visitorName, visitorPhone, purpose, houseNumber, additionalInfo }` | Log unscheduled walk-in visitor & alert host resident (auto-sends reminder after 30s if still `PENDING`) |
| `POST` | `/api/guard/verify-exit` | `{ exitPassCode }` OR `{ exitQrToken }` | Verify exit pass token at gate before sign-out |
| `POST` | `/api/guard/confirm-signout` | `{ passId, gateName }` | Sign visitor out (`status -> EXITED`), invalidate exit token & notify resident |
| `GET` | `/api/guard/visitors-inside` | — | List all visitors currently inside the estate with `durationMinutes` |
| `GET` | `/api/guard/history` | `?name=&phone=&house=&status=&date=` | Searchable gate visitor history |
| `GET` | `/api/guard/profile` | — | Logged-in guard profile, shift & assigned gate |

---

## 6. In-App Notification Bell & WhatsApp Alerts (`/api/notifications`)

| Method | Endpoint | Auth | Body | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/notifications` | Bearer | — | Returns `{ unreadCount, count, notifications }`. Items with `canRespond: true` (`actionStatus === "PENDING"`) display **Confirm** & **Decline** buttons. |
| `POST` | `/api/notifications/:id/respond` | Bearer | `{ decision: "APPROVE" }` or `{ decision: "DECLINE" }` | One-tap Confirm/Decline action directly from the Notification Bell; updates both `Notification` and `VisitorPass` atomically. |
| `PATCH` | `/api/notifications/:id/read` | Bearer | — | Mark a single notification as read |
| `PATCH` | `/api/notifications/read-all` | Bearer | — | Mark all unread notifications as read |
| `GET` / `POST` | `/api/notifications/whatsapp/webhook` | Public | Meta Webhook Payload | Handles Meta WhatsApp Cloud API verification & interactive **Confirm Entry / Decline Entry** button taps |


