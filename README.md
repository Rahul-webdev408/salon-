# GlowAura Salon Website

A responsive salon website with a Node.js/Express API, MongoDB storage, customer appointment/enquiry form, and a password-protected admin dashboard.

## Technology

- Frontend: HTML, CSS, vanilla JavaScript
- Backend: Node.js + Express
- Database: MongoDB
- Email: Resend API (HTTPS)
- Admin password hashing: bcrypt
- Admin sessions: express-session + MongoDB session store

Java is not required for this version. Node.js already runs the backend; adding a separate Java backend would duplicate responsibilities and make this beginner project harder to maintain. A Java/Spring Boot service can be added later if you have a specific Java feature to build.

## Requirements

1. Install Node.js (LTS).
2. Install MongoDB Community Server and make sure its service is running, OR use a MongoDB Atlas connection string.
3. Open this folder in VS Code.

## Setup on Windows

Open the VS Code terminal in this project folder.

### 1. Install packages

```powershell
npm install
```

### 2. Create your environment file

Copy `.env.example` and rename the copy to `.env`.

You can run:

```powershell
Copy-Item .env.example .env
```

Open `.env` and set your own strong `SESSION_SECRET` and `ADMIN_PASSWORD`. Keep `.env` private and never upload it to GitHub.

### 3. Start MongoDB

For a local MongoDB installation, ensure the MongoDB Windows service is running. The default connection is:

```text
mongodb://127.0.0.1:27017/glowaura_salon
```

If using MongoDB Atlas, replace `MONGODB_URI` in `.env` with your Atlas connection string.

### 4. Start the website

```powershell
npm run dev
```

If PowerShell blocks `npm.ps1`, use:

```powershell
npm.cmd run dev
```

Open:

- Customer website: http://localhost:3004
- Admin panel: http://localhost:3004/admin

The first server start creates the admin account from `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` in `.env`.

## How the enquiry feature works

1. A customer fills the appointment form on the public website.
2. The browser sends the form to `POST /api/enquiries`.
3. Express validates the required fields, saves the request in MongoDB, and sends a notification to `ENQUIRY_EMAIL` through Resend.
4. The admin signs in at `/admin`.
5. The dashboard loads saved enquiries from `GET /api/admin/enquiries`.
6. Admin can update a request status or delete it.

### Email setup (Resend)

1. Create a Resend account. For production, add and verify a sending domain you own. For a quick test to your own Resend account email, Resend's `onboarding@resend.dev` sender can be used.
2. Create an API key in Resend with permission to send emails.
3. Set these values in Render (and in local `.env` for local development):
   - `RESEND_API_KEY=...`
   - `RESEND_FROM=GlowAura Salon <no-reply@yourdomain.com>` (or `onboarding@resend.dev` for a test)
   - `ENQUIRY_EMAIL=...` (the salon inbox that should receive enquiries)
4. Redeploy or restart the app. No new npm package is required; the app uses Resend's HTTPS API with Node's built-in `fetch`.
5. If Resend is unavailable or misconfigured, the enquiry is still saved in MongoDB and visible in the admin panel. The form confirms the save and suggests contacting the salon by phone; server logs include the error code, not your API key or customer message.

The old `SMTP_*` Gmail settings are no longer read. You can remove them after confirming Resend works, and rotate them if they were exposed.

## Important before publishing

- Change the default admin email and password.
- Set a long random `SESSION_SECRET`.
- Use MongoDB Atlas or a secured production MongoDB server.
- Deploy behind HTTPS and set `NODE_ENV=production`.
- Replace the sample phone number, address, gallery images and reviews with real salon details.
- Add a privacy notice and obtain consent before collecting customer information.
- The sample photos are loaded from Unsplash and need an internet connection.

## Useful project structure

```text
glowaura-salon/
├── server.js
├── email-service.js
├── package.json
├── .env.example
├── README.md
└── public/
    ├── index.html
    ├── admin.html
    ├── css/style.css
    └── js/
        ├── main.js
        └── admin.js
```
