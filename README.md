# Food Delivery App

A full-stack food-ordering platform built on the MERN stack. It consists of three packages: a REST API, a customer storefront, and an admin console.

| Package | Role | Default port |
|---|---|---|
| `Backend/` | Express + MongoDB REST API, Stripe checkout | 4000 |
| `Frontend/` | Customer storefront (Vite + React) | 5173 |
| `admin/` | Admin console (Vite + React) | 5174 |

---

## Features

### Customer storefront
- Browse a menu filtered by category, with skeleton loading states.
- Cart that persists per user on the server, with guest-cart merging on login.
- Promo-code validation at checkout.
- Stripe-hosted checkout and an order-verification return flow.
- Order history with a delivery status timeline.
- Star ratings on menu items.
- Protected routes for authenticated-only pages.
- Saved delivery addresses: add, edit, delete, set a default and pick one at checkout.
- Cancel an order while it is still `Order Placed`, with an automatic Stripe refund.
- Live order status by polling, which pauses while the tab is hidden.
- Password reset by emailed single-use link.

### Admin console
- Email/password admin login, separate from the customer flow.
- Dashboard with order statistics.
- Add menu items with image upload; list, update and remove them.
- View all orders and advance their delivery status.
- Create, toggle and remove promo codes.
- Edit a dish, replace its photo and mark it in or out of stock.
- Cancel a paid order, which refunds through Stripe, and retry a failed refund.

### API
- JWT authentication with role separation (`user` / `admin`).
- Rate limiting, with a stricter limiter on auth routes.
- Security middleware: Helmet, CORS allow-list, compression, request logging.
- Centralised error handling and fail-fast configuration validation.
- Stripe webhook handling with raw-body signature verification.
- Static image serving for uploaded menu photos.
- Health and runtime-config endpoints.
- Order and password-reset email over SMTP — optional, and never blocking a request.
- Conditional writes throughout, so payment settlement, cancellation and refunds stay
  exactly-once under concurrent requests and webhook retries.

---

## Technology stack

| Layer | Technology |
|---|---|
| Runtime | Node.js with ES modules |
| API framework | Express |
| Database | MongoDB via Mongoose |
| Authentication | `jsonwebtoken`, `bcryptjs`, `validator` |
| Payments | Stripe |
| Uploads | `multer` |
| Security / ops | `helmet`, `cors`, `express-rate-limit`, `compression`, `morgan`, `dotenv` |
| Clients | React 18, Vite, `react-router-dom`, `axios` |
| Notifications | `react-hot-toast` (storefront), `react-toastify` (admin) |

---

## Project structure

```
Food-Delivery-App/
├── Backend/
│   ├── server.js              Boots the HTTP server
│   ├── app.js                 Builds the Express app (importable without a port/DB)
│   ├── config/
│   │   ├── env.js             Validated configuration; throws at boot if incomplete
│   │   ├── db.js              Mongoose connection
│   │   ├── constants.js       ORDER_STATUSES, FOOD_CATEGORIES, toMinorUnits()
│   │   └── paths.js           Upload directory resolution
│   ├── models/                food, user, order, promo schemas
│   ├── controllers/           food, user, cart, order, promo handlers
│   ├── routes/                One router per resource
│   ├── middleware/            auth, admin, errorHandler, rateLimit, upload
│   ├── utils/asyncHandler.js  asyncHandler + ApiError
│   └── scripts/               seedAdmin.js, seedPromos.js, seedFood.js
├── Frontend/src/
│   ├── Pages/                 Home, Cart, PlaceOrder, Verify, MyOrders, NotFound
│   ├── Components/            Navbar, Header, ExploreMenu, FoodDisplay, FoodItem,
│   │                          LoginPopup, OrderTimeline, StarRating, Skeleton,
│   │                          ProtectedRoute, AppDownload, Footer
│   ├── Context/               Shared store (cart, auth, menu)
│   ├── api/                   Axios client
│   └── hooks/
└── admin/src/
    ├── Pages/                 Dashboard, Add, List, Orders, Promos, Login
    ├── Components/            Navbar, Sidebar, StatCard
    ├── Context/, api/, hooks/
```

---

## Data model

| Model | Key fields |
|---|---|
| **user** | `name`, `email` (unique), `password` (hashed, `select: false`), `role` (`user` \| `admin`), `cartData`, `addresses[]`, `tokenVersion`, `passwordResetTokenHash` |
| **food** | `name`, `description`, `price`, `image`, `category` (enum), `isAvailable`, `ratingAverage`, `ratingCount`, `ratings[]` |
| **order** | `items[]` (foodId, name, price, image, quantity), delivery `address` (its own copy, so later edits to a saved address do not rewrite history), amount, status, payment, `stripePaymentIntentId`, `refund{status,…}`, `emailsSent[]` |
| **promo** | `code` (unique), `type` (`percent` \| `flat`), `value`, `minOrder`, `maxDiscount`, `active`, `expiresAt`, `usageLimit`, `usedCount` |

Order statuses flow through `Order Placed → Food Processing → Out for delivery → Delivered`, with `Cancelled` as a separate terminal state.

---

## API reference

Base URL: `http://localhost:4000`

### Users — `/api/user`
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/register` | — | Create a customer account (rate-limited) |
| POST | `/login` | — | Customer login (rate-limited) |
| POST | `/admin/login` | — | Admin login (rate-limited) |
| GET | `/me` | user | Current profile |
| POST | `/forgot-password` | — | Email a reset link (rate-limited; same answer either way) |
| POST | `/reset-password` | — | Consume a reset token and set a new password |
| GET | `/addresses` | user | The caller's saved addresses |
| POST | `/addresses/add` | user | Save an address |
| POST | `/addresses/update` | user | Edit one of the caller's addresses |
| POST | `/addresses/remove` | user | Delete one |
| POST | `/addresses/default` | user | Make one the default |

### Food — `/api/food`
| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/list` | — | List menu items |
| POST | `/rate` | user | Rate an item (1–5) |
| POST | `/add` | admin | Create an item (multipart image upload) |
| POST | `/update` | admin | Update an item |
| POST | `/remove` | admin | Delete an item |

### Cart — `/api/cart` (all require a user)
`POST /add`, `POST /remove`, `POST /get`, `POST /merge`, `POST /clear`

### Orders — `/api/order`
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/place` | user | Create an order and a Stripe session |
| POST | `/verify` | user | Confirm payment on return from Stripe |
| POST | `/userorders` | user | The caller's orders |
| POST | `/reorder` | user | Put a past order back in the cart at current prices |
| POST | `/cancel` | user | Cancel while still `Order Placed`, and refund |
| GET | `/list` | admin | All orders |
| POST | `/status` | admin | Advance delivery status (cancelling refunds too) |
| GET | `/stats` | admin | Dashboard statistics |
| POST | `/refund/retry` | admin | Retry a failed or abandoned refund |
| POST | `/webhook` | Stripe | Signature-verified payment and refund webhooks |

### Promos — `/api/promo`
| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/validate` | — | Check a code against an order total |
| GET | `/list` | admin | List codes |
| POST | `/add` / `/toggle` / `/remove` | admin | Manage codes |

### Utility
`GET /api/health` — uptime probe.
`GET /api/config` — delivery fee, currency, order statuses and categories, so both clients read them instead of hardcoding.

---

## How it works

### App construction
`app.js` builds and returns the Express app, while `server.js` connects the database and opens the port. Separating them lets the app be imported and exercised without binding a port or a database.

### Middleware order
Order matters in two places:

- The **Stripe webhook is mounted before `express.json()`**, because signature verification requires the unparsed raw body.
- **CORS** uses an allow-list callback that permits requests with no `Origin` (curl, health checks) and rejects others with a 403 `ApiError` rather than an unhandled 500.

### Configuration validation
`config/env.js` distinguishes required from optional variables and throws at boot with a precise message when one is missing, rather than failing deep inside a request.

### Payments
Amounts are converted with `toMinorUnits()` because Stripe expects the smallest currency unit (paise for INR).

---

## Installation

Requires Node.js 18+, a MongoDB instance and a Stripe account.

```bash
cd Food-Delivery-App

cd Backend  && npm install && cd ..
cd Frontend && npm install && cd ..
cd admin    && npm install && cd ..
```

---

## Configuration

Each package ships a `.env.example`. Copy it to `.env` and fill it in.

### `Backend/.env`
| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MONGODB_URI` | yes | — | MongoDB connection string |
| `JWT_SECRET` | yes | — | Token signing secret |
| `STRIPE_SECRET_KEY` | yes | — | Stripe secret key |
| `STRIPE_WEBHOOK_SECRET` | no | `''` | Webhook signature secret |
| `PORT` | no | `4000` | API port |
| `NODE_ENV` | no | `development` | Environment |
| `JWT_EXPIRES_IN` | no | `7d` | Token lifetime |
| `FRONTEND_URL` | no | `http://localhost:5173` | Stripe redirect target |
| `ALLOWED_ORIGINS` | no | `http://localhost:5173,http://localhost:5174` | Comma-separated CORS allow-list |
| `DELIVERY_FEE` | no | `120` | Delivery charge |
| `CURRENCY` | no | `inr` | Stripe currency |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | no | — | Used by the admin seed script |

The `Frontend/.env` and `admin/.env` files hold the API base URL (`VITE_*` variables).

---

## Running the application

Run each package in its own terminal:

```bash
# API
cd Backend && npm run dev        # nodemon; npm start for production

# Storefront
cd Frontend && npm run dev       # http://localhost:5173

# Admin console
cd admin && npm run dev          # http://localhost:5174
```

### Seeding

```bash
cd Backend
npm run seed          # all three of the below
npm run seed:admin    # creates the admin account from ADMIN_* variables
npm run seed:promos   # inserts sample promo codes
npm run seed:food     # builds the menu from the photos in uploads/
```

Every seed script is idempotent, so re-running one is safe: existing admins,
promo codes and dishes are skipped rather than duplicated. `seed:food` matches
photos by the `food_<n>` suffix in their filename and ignores a second copy of
the same number.

### Stripe webhooks in development

```bash
stripe listen --forward-to localhost:4000/api/order/webhook
```

Copy the signing secret it prints into `STRIPE_WEBHOOK_SECRET`.

---

## Production build

```bash
cd Frontend && npm run build     # dist/
cd ../admin && npm run build     # dist/
cd ../Backend && npm start
```

Both clients inline `VITE_BACKEND_URL` at build time, so an image or a `dist/`
built against one API URL cannot be repointed afterwards — rebuild instead.

---

## Deployment

### Docker

```bash
cp Backend/.env.example Backend/.env    # fill in the Stripe keys at least
docker compose up --build
docker compose exec api npm run seed
```

| Service | Port | Notes |
|---|---|---|
| `mongo` | — | Data on the `mongo-data` volume |
| `api` | 4000 | Uploads on the `uploads` volume, so photos survive a redeploy |
| `storefront` | 5173 | Static bundle behind nginx |
| `admin` | 5174 | Static bundle behind nginx |

Compose sets `MONGODB_URI` itself, because inside the network the database is
`mongo` rather than `localhost`; everything else is read from `Backend/.env`.
Point the clients at a public API with `VITE_BACKEND_URL`, and set
`FRONTEND_URL` and `ALLOWED_ORIGINS` to the real origins before going live —
the Stripe return URL and the CORS allow-list both come from them.

Each nginx image rewrites unknown paths to `index.html`, without which
`/verify`, `/myorders` and `/reset-password` would 404 on a refresh.

### Continuous integration

`.github/workflows/ci.yml` runs the API tests, lints and builds both clients,
and builds all three Docker images on every push and pull request. The test
job needs no secrets: the harness supplies its own database and stubs.

### Before going live

- Rotate anything that ever sat in a committed `.env` — the MongoDB
  credentials, `JWT_SECRET` and the Stripe keys. Deleting the file does not
  remove it from the history.
- Set a real `STRIPE_WEBHOOK_SECRET` from the Stripe dashboard endpoint, not
  from `stripe listen`, which prints a different secret per session.
- Fill the `SMTP_*` variables, or leave `SMTP_HOST` empty and accept that no
  email is sent.
- Serve over HTTPS, and keep `ALLOWED_ORIGINS` to the exact origins.
