# Food Delivery — Customer Storefront

The customer-facing client for the Food Delivery App. Built with React and Vite.

This is one of three packages. For the full picture — architecture, data models, the complete API reference and environment configuration — see the [root README](../README.md).

---

## What this package does

- Browses the menu, filtered by category, with skeleton loading states.
- Manages the cart, which is persisted per user on the server; a guest cart is merged on login.
- Applies promo codes at checkout.
- Sends the customer to Stripe-hosted checkout and handles the verification return.
- Shows order history with a delivery status timeline.
- Lets customers rate menu items.

---

## Technology stack

| Layer | Technology |
|---|---|
| Framework | React 18 |
| Build tool | Vite |
| Routing | `react-router-dom` |
| HTTP | `axios` |
| Notifications | `react-hot-toast` |
| Styling | Plain CSS per component |

---

## Structure

```
Frontend/src/
├── Pages/         Home, Cart, PlaceOrder, Verify, MyOrders, NotFound
├── Components/    Navbar, Header, ExploreMenu, FoodDisplay, FoodItem,
│                  LoginPopup, OrderTimeline, StarRating, Skeleton,
│                  ProtectedRoute, AppDownload, Footer
├── Context/       Shared store — cart, session and menu state
├── api/           Axios instance and request helpers
└── hooks/
```

### Routes

| Path | Page | Access |
|---|---|---|
| `/` | Home | public |
| `/cart` | Cart | public |
| `/order` | PlaceOrder | protected |
| `/verify` | Verify | protected |
| `/myorders` | MyOrders | protected |
| `*` | NotFound | public |

Protected routes are wrapped in `ProtectedRoute`, which redirects unauthenticated visitors.

Category lists, order statuses and the delivery fee are fetched from the API's `/api/config` endpoint rather than hardcoded here, so the storefront and the admin console always agree.

---

## Setup

```bash
cd Frontend
npm install
cp .env.example .env     # set the API base URL (VITE_*)
```

---

## Running

```bash
npm run dev      # Vite dev server, http://localhost:5173
npm run build    # production bundle into dist/
npm run preview  # serve the built bundle
npm run lint     # ESLint
```

The API must be running — start it from `../Backend` with `npm run dev`.
