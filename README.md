<div align="center">

# 🏢 Employee Management System

### EMS v2.0 — Production Ready

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0+-4479A1?style=for-the-badge&logo=mysql&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.x-000000?style=for-the-badge&logo=express&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-Auth-FB015B?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge)

A full-stack **Employee Management System** built with Node.js, Express, MySQL, and Vanilla JS frontend.
Supports multi-role access, JWT authentication, payroll, leave management, attendance tracking, and more.

[Features](#-features) · [Quick Start](#-quick-start) · [API Docs](#-api-reference) · [Database](#-database-schema) · [Contributing](#-contributing)

</div>

---

## 📸 Pages Overview

| Page         | Description                                 |
| ------------ | ------------------------------------------- |
| `index.html` | Login & Register with role selection        |
| `login.html` | Main dashboard — stats, employees, HR tools |

---

## ✨ Features

| Module                   | What it does                                                         |
| ------------------------ | -------------------------------------------------------------------- |
| 🔐 **Auth System**       | JWT login, register, token refresh, logout, brute-force lock         |
| 👥 **Employees**         | Add, edit, search, filter by department, delete, salary update       |
| 🏢 **Departments**       | Create departments, assign employees, employee count                 |
| 📅 **Attendance**        | Mark daily check-in/out, filter by date/employee, summary report     |
| 🏖 **Leave Management**  | Request leave, HR approve/reject, balance tracker per employee       |
| 💵 **Payroll**           | Auto-generate monthly payroll, process, mark as paid                 |
| 💰 **Salary**            | Update salary with full history tracking                             |
| 📢 **Announcements**     | Post company notices with priority levels and expiry                 |
| 🔐 **User Management**   | Create users, link to employees, activate/deactivate, reset password |
| 🔔 **Notifications**     | Per-user notification system                                         |
| 📊 **Audit Logs**        | Every action tracked — who did what and when                         |
| 🛡️ **Role-Based Access** | Admin, HR, Manager, Employee — different access per role             |
| 🔒 **Security**          | bcrypt passwords, JWT tokens, rate limiting, account locking         |

---

## 🚀 Quick Start

### Prerequisites (आवश्यकताहरू)

Make sure you have these installed before starting:

- [Node.js](https://nodejs.org/) v18 or higher
- [MySQL](https://www.mysql.com/) v8.0 or higher
- npm (comes with Node.js)

### Step 1 — Clone the repository

```bash
git clone https://github.com/YOUR-USERNAME/EMP-ManagementService.git
cd EMP-ManagementService
```

### Step 2 — Setup the database

Open MySQL Workbench or your terminal and run:

```bash
mysql -u root -p < backend/config/emp_management.sql
```

This creates the `emp_management` database with all 12 tables and sample seed data automatically.

> ✅ **Note:** The server also auto-seeds the `roles` and `leave_types` tables on every startup,
> so even if you skip the seed section, registration will work correctly.

### Step 3 — Configure environment

```bash
cd backend
cp .env.example .env
```

Now open `.env` and fill in your values:

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password_here
DB_NAME=emp_management

PORT=3000
NODE_ENV=development

# IMPORTANT: Change this to a long random string in production
JWT_SECRET=your_super_secret_jwt_key_minimum_32_chars
```

### Step 4 — Install dependencies & start

```bash
cd backend
npm install

# Development mode (auto-restarts on file change)
npm run dev

# OR Production mode
npm start
```

### Step 5 — Open in browser

```
Login page : http://localhost:3000/index.html
Dashboard  : http://localhost:3000/dashboard.html
```

---

## 🔐 Default Admin Account

| Field    | Value       |
| -------- | ----------- |
| Username | `admin`     |
| Password | `Admin@123` |
| Role     | Admin       |

---

## 📁 Project Structure

```
emp-system/
│
├── backend/
│   ├── config/
│   │   ├── db.js                  # MySQL connection pool (10 connections)
│   │   └── emp_management.sql             # Full production DB schema + seed data
│   │
│   ├── middleware/
│   │   └── auth.js                # JWT verify + role guard + audit logger
│   │
│   ├── routes/
│   │   ├── auth.js                # Login, Register, Logout, Refresh, Change password
│   │   ├── employees.js           # CRUD + salary update with history
│   │   ├── departments.js         # CRUD + assign employee to department
│   │   ├── attendance.js          # Mark attendance + reports + summary
│   │   ├── leave.js               # Request, approve/reject, balance tracker
│   │   ├── payroll.js             # Generate, process, mark paid, my payslips
│   │   ├── announcements.js       # Post notices + per-user notifications
│   │   └── users.js               # User CRUD + toggle active + reset password
│   │
│   ├── server.js                  # Main Express app + rate limiting + auto-seed
│   ├── package.json
│   └── .env.example               # Copy to .env and fill your values
│
├── frontend/
│   ├── index.html                 # Login + Register page (role selector)
│   └── dashboard.html                 # Main dashboard (JWT protected)
│
├── .gitignore
├── CONTRIBUTING.md
└── README.md
```

---

## 🌐 API Reference

All protected routes require the header:

```
Authorization: Bearer <your_jwt_token>
```

### 🔑 Auth — `/api/auth`

| Method | Endpoint                    | Auth | Description                                |
| ------ | --------------------------- | ---- | ------------------------------------------ |
| `POST` | `/api/auth/register`        | ❌   | Create new account with role               |
| `POST` | `/api/auth/login`           | ❌   | Login → returns JWT access + refresh token |
| `POST` | `/api/auth/refresh`         | ❌   | Get new access token using refresh token   |
| `POST` | `/api/auth/logout`          | ✅   | Logout and clear refresh token             |
| `GET`  | `/api/auth/me`              | ✅   | Get current logged-in user info            |
| `PUT`  | `/api/auth/change-password` | ✅   | Change own password                        |

**Login request body:**

```json
{
  "username": "admin",
  "password": "Admin@123"
}
```

**Login response:**

```json
{
  "success": true,
  "data": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "user": {
      "id": 1,
      "username": "admin",
      "role": "admin",
      "fullName": "Admin User"
    }
  }
}
```

---

### 👥 Employees — `/api/employees`

| Method   | Endpoint                    | Role     | Description                                              |
| -------- | --------------------------- | -------- | -------------------------------------------------------- |
| `GET`    | `/api/employees`            | All      | List all — supports `?search=` `?department=` `?status=` |
| `GET`    | `/api/employees/:id`        | All      | Get single employee                                      |
| `POST`   | `/api/employees`            | Admin/HR | Add new employee                                         |
| `PUT`    | `/api/employees/:id`        | Admin/HR | Update employee details                                  |
| `PUT`    | `/api/employees/:id/salary` | Admin/HR | Update salary (saves history)                            |
| `DELETE` | `/api/employees/:id`        | Admin    | Delete employee                                          |

---

### 🏢 Departments — `/api/departments`

| Method | Endpoint                      | Role     | Description                   |
| ------ | ----------------------------- | -------- | ----------------------------- |
| `GET`  | `/api/departments`            | All      | List all with employee count  |
| `POST` | `/api/departments`            | Admin/HR | Create department             |
| `PUT`  | `/api/departments/:id/assign` | Admin/HR | Assign employee to department |

---

### 📅 Attendance — `/api/attendance`

| Method | Endpoint                  | Role     | Description                                                 |
| ------ | ------------------------- | -------- | ----------------------------------------------------------- |
| `GET`  | `/api/attendance`         | All      | List — supports `?date=` `?employee_id=` `?month=` `?year=` |
| `POST` | `/api/attendance`         | Admin/HR | Mark attendance (upsert by employee+date)                   |
| `GET`  | `/api/attendance/summary` | Admin/HR | Monthly summary per employee                                |

---

### 🏖 Leave — `/api/leave`

| Method   | Endpoint                    | Role             | Description                              |
| -------- | --------------------------- | ---------------- | ---------------------------------------- |
| `GET`    | `/api/leave/types`          | All              | List leave types                         |
| `GET`    | `/api/leave`                | All              | My requests (employee) or all (admin/HR) |
| `POST`   | `/api/leave`                | All              | Submit leave request                     |
| `PUT`    | `/api/leave/:id/approve`    | Admin/HR/Manager | Approve or reject                        |
| `DELETE` | `/api/leave/:id`            | All              | Cancel pending request                   |
| `GET`    | `/api/leave/balance/:empId` | All              | Leave balance by year                    |

---

### 💵 Payroll — `/api/payroll`

| Method | Endpoint                   | Role     | Description                     |
| ------ | -------------------------- | -------- | ------------------------------- |
| `GET`  | `/api/payroll`             | Admin/HR | List payroll records            |
| `GET`  | `/api/payroll/my`          | Employee | My payslips                     |
| `POST` | `/api/payroll/generate`    | Admin/HR | Auto-generate for all employees |
| `PUT`  | `/api/payroll/:id/process` | Admin/HR | Move draft → processed          |
| `PUT`  | `/api/payroll/:id/pay`     | Admin/HR | Move processed → paid           |

---

### 📢 Announcements — `/api/announcements`

| Method   | Endpoint                                | Role     | Description           |
| -------- | --------------------------------------- | -------- | --------------------- |
| `GET`    | `/api/announcements`                    | All      | Active announcements  |
| `POST`   | `/api/announcements`                    | Admin/HR | Post new announcement |
| `PUT`    | `/api/announcements/:id`                | Admin/HR | Edit announcement     |
| `DELETE` | `/api/announcements/:id`                | Admin/HR | Soft delete           |
| `GET`    | `/api/announcements/notifications/me`   | All      | My notifications      |
| `PUT`    | `/api/announcements/notifications/read` | All      | Mark all as read      |

---

### 🔐 Users — `/api/users`

| Method   | Endpoint                        | Role     | Description                                  |
| -------- | ------------------------------- | -------- | -------------------------------------------- |
| `GET`    | `/api/users`                    | Admin/HR | List all users with role and linked employee |
| `GET`    | `/api/users/:id`                | Admin/HR | Get single user                              |
| `POST`   | `/api/users`                    | Admin    | Create user account                          |
| `PUT`    | `/api/users/:id`                | Admin    | Update role or employee link                 |
| `PUT`    | `/api/users/:id/toggle`         | Admin    | Activate or deactivate account               |
| `PUT`    | `/api/users/:id/unlock`         | Admin/HR | Unlock locked account                        |
| `PUT`    | `/api/users/:id/reset-password` | Admin    | Reset any user's password                    |
| `DELETE` | `/api/users/:id`                | Admin    | Delete user                                  |

---

### 📊 Other Endpoints

| Method | Endpoint          | Role  | Description                                  |
| ------ | ----------------- | ----- | -------------------------------------------- |
| `GET`  | `/api/dashboard`  | All   | Stats: employees, attendance, leaves, salary |
| `GET`  | `/api/audit-logs` | Admin | Last 100 system actions                      |
| `GET`  | `/api/health`     | ❌    | Server health check                          |

---

## 🗄️ Database Schema

12 tables in the `emp_management` database:

```
roles              → 4 user roles (admin, hr, manager, employee)
departments        → company departments with manager FK
employees          → main employee records
users              → login accounts linked to employees
attendance         → daily check-in/out records
salary_history     → every salary change logged
leave_types        → annual, sick, casual, maternity, etc.
leave_requests     → employee leave applications + approval
payroll            → monthly payroll per employee
announcements      → company notices with priority + expiry
audit_logs         → every system action (who, what, when, IP)
notifications      → per-user notification inbox
```

---

## 🛡️ Security Features

| Feature                    | How it works                                                          |
| -------------------------- | --------------------------------------------------------------------- |
| **Password hashing**       | bcrypt with 12 salt rounds — passwords are never stored as plain text |
| **JWT tokens**             | Access token (8h) + Refresh token (7d) — stateless authentication     |
| **Brute-force protection** | Account locked for 15 minutes after 5 failed login attempts           |
| **Rate limiting**          | 200 requests per 15 min globally, 20 per 15 min on auth routes        |
| **Role-based access**      | Every route checks `req.user.role` before executing                   |
| **Audit logging**          | Every create/update/delete/login saved to `audit_logs` with IP        |
| **Helmet.js**              | HTTP security headers on all responses                                |

---

## 👥 User Roles

| Role            | Access                                                            |
| --------------- | ----------------------------------------------------------------- |
| **Admin** 🛡️    | Full access — everything including user management and audit logs |
| **HR** 👩‍💼       | Employee management, leave approval, payroll, announcements       |
| **Manager** 🏢  | View employees in department, approve leave requests              |
| **Employee** 👤 | Own profile, own attendance, submit leave, view announcements     |

---

## ⚙️ Environment Variables

| Variable       | Required | Description                                          |
| -------------- | -------- | ---------------------------------------------------- |
| `DB_HOST`      | ✅       | MySQL host (usually `localhost`)                     |
| `DB_PORT`      | ✅       | MySQL port (usually `3306`)                          |
| `DB_USER`      | ✅       | MySQL username                                       |
| `DB_PASSWORD`  | ✅       | MySQL password                                       |
| `DB_NAME`      | ✅       | Database name (`emp_management`)                     |
| `PORT`         | ✅       | Server port (default `3000`)                         |
| `JWT_SECRET`   | ✅       | Secret key for JWT signing — must be long and random |
| `NODE_ENV`     | ❌       | `development` or `production`                        |
| `FRONTEND_URL` | ❌       | Frontend URL for CORS (default `*`)                  |

---

## 🔧 Scripts

```bash
npm run dev     # Start with nodemon (auto-restart on file change)
npm start       # Start normally (production)
```

---

## 📦 Dependencies

| Package              | Version | Purpose                             |
| -------------------- | ------- | ----------------------------------- |
| `express`            | ^4.19   | Web framework                       |
| `mysql2`             | ^3.9    | MySQL driver with Promise support   |
| `bcryptjs`           | ^2.4    | Password hashing                    |
| `jsonwebtoken`       | ^9.0    | JWT token creation and verification |
| `dotenv`             | ^16.4   | Environment variable loading        |
| `helmet`             | ^7.1    | HTTP security headers               |
| `cors`               | ^2.8    | Cross-origin resource sharing       |
| `morgan`             | ^1.10   | HTTP request logger                 |
| `express-rate-limit` | ^7.3    | Rate limiting                       |
| `express-validator`  | ^7.1    | Input validation                    |
| `nodemon` _(dev)_    | ^3.1    | Auto-restart in development         |

---

## 🤝 Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on how to contribute to this project.

---

## 📄 License

This project is licensed under the **MIT License** — see the [LICENSE](./LICENSE) file for details.

---

## 🙏 Acknowledgements

Built with ❤️ for Nepal 🇳🇵

---

<div align="center">
  <sub>EMS v2.0 · Node.js + MySQL + Vanilla JS</sub>
</div>
