# Ve R Mobility Solutions — Machine Care Platform

A mobile-first MERN application for machine installation, customer registration, service tickets, and back-office operations for an automation/equipment business.

## Features

- Machine QR codes open a mobile-first portal chooser for Engineer or Customer
- Engineers sign in with an admin-provided mobile number and password before recording installations
- Customers verify their registered phone by OTP before accessing machine registration or service requests
- Installable customer PWA with Android and iPhone home-screen icons
- Engineer password-based access to assigned service tickets
- Engineer installation and service reports with required training, manager, owner, and mechanic contacts, manually entered address, GPS coordinates, installation and attendance photos, an optional PDF invoice copy, an optional customer-facing engineer remark, and a required text report
- Main admin dashboard links Customers, Sales, Service, Installation and Expense approvals. QR generation stays under Service. Sales and expense pages include role-based reporting.
- QR-scoped customer access to a registered machine's service history and ticket form on each scan
- Resized installation and ticket photo uploads with server-side type and size limits
- Admin dashboard with summary cards, search, filters, status updates, role-based access, and deletion for machines, service tickets, and customers
- Data-backed ticket activity dashboard and filtered Excel exports for installations, customers, tickets, and machine master data
- Email/notification hooks with mock providers in development
- Seed data for admin, engineers, and sample machines
- PWA-friendly frontend with branded, responsive styling

## Using machine QR codes on a phone

Machine QR codes open a mobile portal chooser at `/m/:machineCode`. Customers choose **Customer**, verify their phone by OTP, then register an installed machine or access their own service requests. Engineers choose **Engineer** and sign in with the mobile number and password created for them by an admin before recording installation details. Admins can add engineers and set or reset their passwords in **Admin → Team members**; share each password securely with its engineer. Engineers use the QR installation flow and `/engineer` to record installations, view assigned service requests, submit installation or service reports, and update ticket status. Reports require the training recipient's name and number, manager/owner/mechanic names and numbers, State, District, City, PIN code, a required text report, a separate installation photo and attendance photo, and GPS coordinates. Engineers can capture GPS in the browser or enter coordinates manually, and enter the address fields themselves; no paid geocoding API is required. Browser location access requires HTTPS (localhost is permitted for development). New requests appear in the admin ticket dashboard and can be assigned to active field engineers or service team members. When assigned, field engineers receive an SMS. Configure Twilio credentials or an MSG91 assignment flow (`MSG91_ASSIGNMENT_TEMPLATE_ID`) to deliver assignment SMS; in development or when SMS is not configured, notification details are logged and the admin dashboard reports that delivery was unavailable. Email alerts require `BACK_OFFICE_EMAILS` and working SMTP settings; tickets remain visible in the dashboard regardless. The customer app home is `/app`. On Android, use the browser's **Install app** option; on iPhone, use **Share → Add to Home Screen**.

For local phone testing, set `PUBLIC_APP_URL` to the computer's Wi-Fi address (for example, `http://192.168.1.25:5173`) and add that origin to `CLIENT_URL`. Connect the phone to the same Wi-Fi network, restart the app, and generate or re-download QR codes. The phone-accessible local URL works for browser testing, but installing a PWA on a phone requires HTTPS. For customer use outside the local network and PWA installation, deploy the app on HTTPS and set both values to its public URL.

## Stack

- Frontend: React + Vite + custom responsive CSS + React Router
- Backend: Node.js + Express.js + Mongoose + JWT
- Database: MongoDB
- Excel: ExcelJS
- QR generation: qrcode
- Notifications: nodemailer + provider abstraction
- Validation: express-validator + Zod on the client
- Uploads: Multer disk storage in development (images resized in the browser, 5 MB server-side limit)

## Project Structure

```text
QRcode/
├─ client/
│  ├─ public/
│  ├─ src/
│  ├─ index.html
│  ├─ package.json
│  └─ vite.config.js
├─ server/
│  ├─ src/
│  ├─ package.json
│  └─ uploads/
├─ .gitignore
├─ package.json
├─ package-lock.json
├─ README.md
└─ node_modules/
```

## Prerequisites

- Node.js 24 LTS (see `.nvmrc`)
- MongoDB running locally or MongoDB Atlas connection
- npm

## Environment Setup

Create a private `.env` file in the repository root and add the configuration values below for your environment. The backend loads this root-level file even when started through its workspace script. Do not upload `.env` to GitHub.

Example values:

```env
NODE_ENV=development
COMPANY_NAME=Ve R Mobility Solutions
PORT=4001
MONGODB_URI=mongodb://127.0.0.1:27017/qr-machine-care
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_URL=http://localhost:5173
PUBLIC_APP_URL=http://localhost:5173
BACK_OFFICE_EMAILS=ops@company.com,service@company.com
ADMIN_NAME=System Administrator
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=ChangeThisPassword123!
VITE_COMPANY_NAME=Ve R Mobility Solutions
VITE_SUPPORT_EMAIL=support@your-domain.com
VITE_SUPPORT_PHONE=7710 900 333
```

The support phone defaults to Ve R Mobility Solutions at `7710 900 333`; set `VITE_SUPPORT_PHONE` to override it. Add a real support email before sharing QR codes if email support is required.

### Send customer verification codes by SMS

Engineer sign-in uses admin-created passwords and does not send OTPs. Customer OTPs can be sent by MSG91 or Twilio when provider credentials are configured, including during local development. For MSG91, create and approve an OTP Flow template that accepts the `OTP` variable, then add these private settings to the root `.env`:

```env
MSG91_AUTH_KEY=your-msg91-auth-key
MSG91_TEMPLATE_ID=your-approved-otp-flow-template-id
```

For Twilio instead, configure `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_FROM` with credentials and a sender enabled for SMS to your customers' countries. MSG91 is used if both providers are configured. Phone numbers are stored/entered as digits; 10-digit Indian numbers are sent with the `91` country code. Keep provider credentials private, restart the server after changing `.env`, and check the provider's delivery logs if a message does not arrive. Without SMS credentials, development uses a test code shown on screen; production requires a configured provider.

Install dependencies from the repo root:

```bash
npm install
```

## Run the App

### Start both frontend and backend together

```bash
npm run dev
```

### Or run each separately

Backend:

```bash
npm run dev -w server
```

Frontend:

```bash
npm run dev -w client
```

## Seed Data

When no `MONGODB_URI` is configured and a local MongoDB server is unavailable, development startup uses an in-memory MongoDB and creates a sample admin, engineer, and machines automatically. This data is cleared when the app stops.

For persistent data, configure a local MongoDB service or MongoDB Atlas in `MONGODB_URI`, then run the seed script:

```bash
npm run seed
```

Default development admin credentials:

Opening `/` now redirects to `/login`. Normal API startup ensures one protected **System Administrator** using `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD`. An existing active administrator at that email is reused without changing its password. Repeated startup does not create duplicate accounts. The designated system administrator cannot be deleted from employee management; existing team accounts remain intact. Production creation requires an explicitly configured password. `ADMIN_PASSWORD` sets the initial password and does not reset later password changes.

- Email: `admin@example.com`
- Password: `ChangeThisPassword123!`

Change these values in `.env` before exposing the app to a network. The seed script requires a persistent MongoDB connection; it intentionally does not seed a temporary in-memory database that disappears on exit.

## Production Notes

- Set `JWT_SECRET`, `MONGODB_URI`, and production email credentials before deployment.
- Configure `MONGODB_URI` to use persistent storage; in-memory mode is development-only.
- Configure a durable upload volume or replace local disk storage with Cloudinary/S3 before deploying multiple backend instances.
- Replace mock OTP and notification logic with actual provider services when ready.
- Use a production MongoDB cluster and configure CORS and security headers appropriately.
- Synchronous Excel exports are capped at 5,000 rows; narrow filters for larger datasets.

## Admin Access

- Login page: `http://localhost:5173/login`
- Protected admin routes: `http://localhost:5173/admin`

## Future Improvements

- WhatsApp bot integration
- Warranty tracking
- AMC reminders
- Spare-parts management
- Multi-language support (English, Hindi, Marathi)

## Deployment

- Backend: Render / Railway / AWS
- Frontend: Vercel / Netlify
- Database: MongoDB Atlas

## Important

This project is a functional development implementation. Configure persistent MongoDB, secure production secrets, durable image storage, and real OTP/email providers before deploying it for live customer data.

## Current workflows

- Admin: /login and /admin. Shared customer directory: /admin/customers. Admins can edit customers, review editor history and soft-delete records while retaining linked history.
- Sales: /sales/login. The mobile app includes shared customers, nearby search, read-only admin quotations, payments and expense claims.
- Engineers: /engineer. The mobile app includes assigned jobs, shared customers, nearby search and expense claims.
- QR generator: Service > QR generator only. Customer scans require identity verification; staff scans require their appropriate login. Engineer QR linking captures GPS and supports offline retry.
- Expenses: staff submit claims with private bill uploads; admins review them at /admin/expenses, track advances and record settlements/returns.
- Payments: Admin > Sales > Payments (/admin/sales/payments); sales staff use /sales/payments. Creating a sale adds no revenue. Offline receipts require admin confirmation; confirmed payments minus completed refunds determine revenue. Partial payments, rejection, refunds and audit history are supported.
- Existing manual Billed/Collected finance entries remain separate from the confirmed-payment ledger. Existing orders are not automatically converted to payment sales.
- Customer portal PDF invoices and warranty tracking are not yet implemented.

## Additional configuration and storage

Set these in the private root .env as needed:

| Variable | Purpose |
| --- | --- |
| SALES_PII_KEY | 64 hexadecimal characters for sales data encryption; required in production. Preserve this key for recovery. |
| GOOGLE_MAPS_API_KEY | Server-side address geocoding. Nearby search also works with saved GPS without this key. |
| RAZORPAY_KEY_ID | Razorpay public key ID for online checkout. |
| RAZORPAY_KEY_SECRET | Private Razorpay API secret. |
| RAZORPAY_WEBHOOK_SECRET | Secret shared with the Razorpay webhook configuration. |
| FINANCE_RECEIPT_DIR | Optional override for private expense receipt storage. |

Order conversion uses MongoDB transactions and requires a replica set or Atlas. Customer location uses GeoJSON coordinates in longitude/latitude order with 2dsphere indexes. Nearby search excludes customers without saved coordinates. Capture GPS or save a valid address to locate them. Camera and GPS access require HTTPS or localhost.

For online payments, configure the public webhook URL https://YOUR_APP/api/webhooks/payment for payment.captured, order.paid and refund.processed. The backend verifies the raw-body signature, order, amount and currency. Browser checkout callbacks do not confirm revenue. Process online refunds through Razorpay; record already-completed offline refunds in the admin ledger. Live Razorpay checkout still requires credentials and webhook-delivery verification.

Back up MongoDB, server/uploads and server/private-receipts (or FINANCE_RECEIPT_DIR). Private receipts require owner/admin authentication. Use durable shared storage for multiple backend instances. Offline queues and cached customer data use browser storage; clearing it removes unsynced work.

## Checks

Build the frontend:

~~~sh
npm run build
~~~

Run relevant backend tests sequentially using isolated test databases:

~~~sh
node --test --test-concurrency=1 server/test/payments.test.js server/test/sales-api.test.js server/test/nearby.test.js server/test/finance.test.js server/test/qr.test.js server/test/qr-scan.test.js
~~~

After building, optionally check mobile layouts with isolated test data (requires Chrome installed at the Windows path used in the script):

~~~sh
node server/test/mobile-layout-audit.mjs /sales/payments /sales/nearby /engineer/customers
~~~


## Production deployment (one HTTPS address)

Use Node.js 24 LTS. Deploy from the repository root, keeping both workspaces and `server/assets/quotation/`.

1. Install dependencies: `npm ci --include=dev` (Vite is needed during the build).
2. Build React: `npm run build`.
3. Set host environment variables using `.env.production.example` as the checklist. Set `NODE_ENV=production`; do not upload your local `.env` file. For a single-address deployment, leave `VITE_API_URL` unset: the browser uses `/api` and `/uploads` on the same origin.
4. Run `npm run check:deploy`, then `npm test`. The preflight prints missing variable names without printing secret values; it does not connect to or change your database.
5. Start with `npm start`. Express serves the built React app, API and uploads together. Direct links and refreshes such as `/hr/payroll` and `/admin/customers` load the React app; unknown `/api/...` routes keep JSON 404 responses.
6. Configure the host's HTTPS address and health check `/api/health`. The health check returns 503 if MongoDB disconnects. Set `PUBLIC_APP_URL` and `CLIENT_URL` to the permanent HTTPS origin before generating stickers.

Use MongoDB Atlas or a replica set for order conversion. Allow your host to reach MongoDB. Production does not fall back to an in-memory database or demo seed data. Real customer OTP needs MSG91 or Twilio credentials; the development verification code is never shown in production.

Mount persistent storage and point `UPLOAD_DIR` and `FINANCE_RECEIPT_DIR` to separate directories on that disk. Keep these files when redeploying, with storage and database backups. An ephemeral deployment filesystem will lose photos and receipts. Hosts without persistent disks need a storage integration before handling real uploads.

Keep `JWT_SECRET` and `SALES_PII_KEY` stable between deployments. Older development data may use the fallback key derived from its JWT secret; migrate that data or preserve the derived key securely before changing either secret. If migrating existing encrypted customer data, retain its existing encryption key; do not generate a replacement key without a migration. Supply secrets through the host environment, never frontend `VITE_*` variables. `ADMIN_EMAIL` and `ADMIN_PASSWORD` bootstrap the designated admin without resetting an existing password.

Frontend branding variables (`VITE_COMPANY_NAME`, support email/phone) are read at build time. Backend variables are read at startup. Changing frontend variables requires a rebuild. Verify login, SMS, camera/GPS, uploads and quotation PDFs on the actual HTTPS host before sharing it with customers. No hosting account, DNS, tunnel or deployment has been created by these source changes.
