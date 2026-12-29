# PulseDesk

PulseDesk is a full-stack AI Customer Support Automation platform built with the MERN stack. It includes JWT authentication, role-based workspaces, support tickets, AI triage, live chat, notifications, file uploads, email hooks, and deployment-ready structure for Vercel, Render, and MongoDB Atlas.

## Tech Stack

- MongoDB and Mongoose
- Express.js and Node.js
- React with Vite
- Tailwind CSS
- JWT authentication
- Socket.IO
- OpenAI API-ready AI service with local fallbacks
- Cloudinary uploads with local development storage when credentials are absent
- Nodemailer email notifications

## Project Structure

```text
PulseDesk/
  pulseDeskFrontEnd/              React, Vite, Tailwind frontend
  pulseDeskBackEnd/              Express, MongoDB, Socket.IO backend
  README.md
  package.json         npm workspace scripts
```

## Features

- Authentication: signup, login, JWT sessions, protected routes, superadmin, admin, manager, agent and customer roles
- Tickets: create, upload attachments, track status, priority, category, assignment, tags
- AI: generated summary, suggested reply, sentiment scoring, automatic priority detection
- Real-time: Socket.IO live chat, ticket update broadcasts, typing indicators
- Dashboard: ticket totals, status/priority/sentiment breakdowns, response time metric
- Notifications: persistent notifications for ticket activity and assignments
- Deployment: Vercel config for frontend, Render blueprint for backend, Atlas-ready env config

## Getting Started

### Prerequisites

- Node.js 22.13+ or 24
- MongoDB local instance or MongoDB Atlas cluster
- Cloudinary account for production uploads
- OpenAI API key for AI responses
- Resend API key and verified sender for Render Free, or SMTP credentials elsewhere

### Install

```bash
npm ci
```

### Environment

Create server and client env files:

```bash
cp pulseDeskBackEnd/.env.example pulseDeskBackEnd/.env
cp pulseDeskFrontEnd/.env.example pulseDeskFrontEnd/.env
```

Minimum backend values:

```env
MONGO_URI=mongodb://127.0.0.1:27017/pulsedesk
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_URL=http://localhost:5173
```

Optional production integrations:

```env
OPENAI_API_KEY=
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
RESEND_API_KEY=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASS=
```

### Set up the first production administrator

In a trusted server shell with the production database configured, set temporary secrets `BOOTSTRAP_EMAIL` and `BOOTSTRAP_PASSWORD` (12 or more characters, at most 72 UTF-8 bytes). Use a new email address. Run `npm run bootstrap:admin -w pulsedesk-server` from the repository root once, then remove both temporary variables. This command refuses to overwrite an account or create another superadmin. Never put these secrets in the frontend.

Staff and customers can change their passwords under Account. This signs them out on all devices. Deactivation or changing staff to a customer releases their assigned tickets to the unassigned queue, including historical tickets. Staff can check Internal note before sending a text note. Attachment URLs are public to anyone with the link.

### Seed Demo Users

```bash
npm run seed --workspace pulsedesk-server
```

Local demo accounts only. The script skips existing users and refuses production or remote databases. Use a fresh local database for the passwords below. Never reuse these credentials on a hosted instance.

| Email | Local password |
| --- | --- |
| superadmin@pulsedesk.dev | SuperAdmin123! |
| admin@pulsedesk.dev | Admin123! |
| manager@pulsedesk.dev | Manager123! |
| agent@pulsedesk.dev | Agent123! |
| customer@pulsedesk.dev | Customer123! |

Public signup creates customers. Administrators manage accounts under People. Only superadmins can grant or modify superadmin access.

### Run Locally

```bash
npm run dev
```

Frontend: `http://localhost:5173`

Backend: `http://localhost:5000`

Health check: `http://localhost:5000/health`

## API Overview

### Auth

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/logout` ends all sessions for the account
- `POST /api/auth/refresh` accepts the refresh token in the JSON body
- `POST /api/auth/change-password` (signed in)
- `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`
- `GET /api/auth/me`
- `GET /api/auth/users` staff only

### Tickets

- `GET /api/tickets`
- `POST /api/tickets`
- `GET /api/tickets/:id`
- `PATCH /api/tickets/:id` staff only
- `PATCH /api/tickets/:id/assign` staff only
- `POST /api/tickets/:ticketId/messages`
- `GET /api/tickets/analytics` staff only

### Notifications

- `GET /api/notifications`
- `PATCH /api/notifications/:id/read`

## Real-Time Events

Client emits:

- `ticket:join`
- `typing`
- `message:send`

The server emits `tickets:changed` to refresh authorized ticket data, `notification:created` for the recipient, and `typing` for ticket rooms. Deploy both halves together. Existing users will need to sign in again after the token format change.

## Deployment

### Frontend on Vercel

1. Set project root to `pulseDeskFrontEnd`.
2. Build command: `npm run build`.
3. Output directory: `dist`.
4. Add `VITE_API_URL=https://your-render-api.onrender.com/api`.
5. Add `VITE_SOCKET_URL=https://your-render-api.onrender.com`.

### Backend on Render

1. Use `render.yaml` or create a Web Service.
2. Root directory: `pulseDeskBackEnd`.
3. Build command: `npm install`.
4. Start command: `npm start`.
5. Add MongoDB Atlas, JWT, Cloudinary, mail, OpenAI, and `CLIENT_URL` env values.

### MongoDB Atlas

1. Create an Atlas cluster.
2. Add your Render outbound IP or allow access as appropriate for your environment.
3. Create a database user.
4. Set `MONGO_URI` in Render.

### Production email and readiness

Render Free blocks common SMTP ports. Set `RESEND_API_KEY` and a verified `MAIL_FROM` on the server for HTTPS email. This sends password reset links, assignment notices and reply emails through Resend. A configured Resend key takes precedence over SMTP. For other hosts, leave the key blank to use the existing SMTP settings.

The Render health check uses `/health`, which returns 503 if MongoDB is disconnected. This endpoint does not verify external providers.

## Verification

Run `npm run lint`, `npm run build`, and `npm test` at the repository root. The tests use temporary MongoDB databases and an isolated upload directory. The first run needs a MongoDB binary download.

Run `npm run check:integrations -w pulsedesk-server` in the environment holding the credentials. It checks MongoDB, SMTP authentication, Cloudinary ping and OpenAI model access without sending email, uploading files or submitting ticket data by default. The default Resend check reports unverified delivery and exits nonzero. To send one real test email, set `PULSEDESK_TEST_RECIPIENT` to your own test inbox for that command only. Provider acceptance does not prove inbox delivery. Missing providers or failed checks return a nonzero status. Confirm delivery, uploads and model generation separately with a staging account.

- Set `CLIENT_URL` to the frontend origin, and use a unique random `JWT_SECRET` of at least 32 characters in production. Keep all private values on the backend.
- Set `MAIL_FROM` to a sender authorized by the mail provider. Password recovery requires working email. Assignment and reply notifications still appear in the app if mail fails.
- Cloudinary is required for production attachments. Development files are stored under `pulseDeskBackEnd/public/uploads`. Treat attachment links as public.
- OpenAI is optional. If absent or unavailable, PulseDesk uses local keyword rules. Configuring it sends ticket titles and descriptions to OpenAI.
