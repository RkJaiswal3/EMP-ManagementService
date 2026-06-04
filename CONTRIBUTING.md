# 🤝 Contributing to EMS

Thank you for your interest in contributing! Here is how to get started.

---

## 🔧 Local Setup

```bash
git clone https://github.com/YOUR_USERNAME/EMP-ManagementService.git
cd EMP-ManagementService
cd backend
cp .env.example .env   # fill your DB credentials
npm install
npm run dev
```

---

## 🌿 Branch Naming

| Type        | Example                       |
| ----------- | ----------------------------- |
| New feature | `feature/add-export-pdf`      |
| Bug fix     | `fix/login-role-error`        |
| Improvement | `improve/payroll-calculation` |

---

## ✅ Before submitting a Pull Request

- [ ] Test your changes locally
- [ ] Make sure existing features still work
- [ ] Keep `.env` out of commits (it's in `.gitignore`)
- [ ] Write clear commit messages

---

## 💬 Commit Message Format

```
type: short description

Examples:
feat: add PDF payslip export
fix: role not saving on register
improve: employee search performance
docs: update API reference
```

---

## 🐛 Reporting Bugs

Open a GitHub Issue and include:

- What you expected to happen
- What actually happened
- Steps to reproduce
- Node.js and MySQL version

---

Built with ❤️ for proper system!
