# Food Delivery — Admin Console

The staff-facing client for the Food Delivery App. Built with React and Vite.

This is one of three packages. For the full picture — architecture, data models, the complete API reference and environment configuration — see the [root README](../README.md).

---

## What this package does

- Admin login, separate from the customer flow (`POST /api/user/admin/login`).
- Dashboard of order statistics from `GET /api/order/stats`.
- Add menu items with an image upload; list, update and remove them.
- Review all orders and advance their delivery status.
- Create, toggle and remove promo codes.

Every route it calls is guarded server-side by both `authMiddleware` and `adminMiddleware`, so a user account without the `admin` role cannot drive this console even with a valid token.

---

## Technology stack

| Layer | Technology |
|---|---|
| Framework | React 18 |
| Build tool | Vite |
| Routing | `react-router-dom` |
| HTTP | `axios` |
| Notifications | `react-toastify` |
| Styling | Plain CSS per component |

---

## Structure

```
admin/src/
├── Pages/
│   ├── Login.tsx-equivalent (Login)   Admin sign-in
│   ├── Dashboard                      Order statistics
│   ├── Add                            Create a menu item (multipart upload)
│   ├── List                           Menu management
│   ├── Orders                         All orders and status transitions
│   └── Promos                         Promo-code management
├── Components/   Navbar, Sidebar, StatCard
├── Context/      Session and shared state
├── api/          Axios instance and request helpers
└── hooks/
```

Order statuses and food categories come from the API's `/api/config` endpoint, so the status dropdown here always matches the timeline shown to customers.

---

## Setup

```bash
cd admin
npm install
cp .env.example .env     # set the API base URL (VITE_*)
```

An admin account must exist. Create one from the backend:

```bash
cd ../Backend
npm run seed:admin       # uses ADMIN_NAME / ADMIN_EMAIL / ADMIN_PASSWORD
```

---

## Running

```bash
npm run dev      # Vite dev server, http://localhost:5174
npm run build    # production bundle into dist/
npm run preview  # serve the built bundle
npm run lint     # ESLint
```

The API must be running — start it from `../Backend` with `npm run dev`. Port 5174 is in the backend's default `ALLOWED_ORIGINS`; if you change it, update that variable too or CORS will reject the requests with a 403.
