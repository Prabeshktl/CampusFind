# CampusFind — Kyungsung University

CampusFind is a Node.js + Express + SQLite university portal. The existing campus map and Kakao Map navigation are retained.

## Features
- Email/password registration and login with a persistent 7-day session cookie.
- Student and professor account roles.
- Student dashboard with assignment list and file submissions.
- Professor dashboard tools to publish assignments, review/download submissions, and save grades/feedback.
- SQLite tables for users, buildings, timetable, lost & found, notifications, assignments, and submissions.
- Campus facilities shortcuts and the existing Leaflet/Kakao Map campus navigation.

## Run locally
1. Install Node.js (18+ recommended).
2. In this folder, run `npm install`.
3. Copy `.env.example` to `.env` and set a strong unique `JWT_SECRET`.
4. Run `npm start`.
5. Open `http://localhost:3000`.

The server initializes the SQLite schema and seeds the campus building directory on startup. The database file is created as `campusfind.db`.

## Important deployment notes
- Professor role selection is currently enabled for prototype testing. Before public deployment, restrict professor registration with university email verification, an invitation code, or administrator approval.
- Set a strong `JWT_SECRET`, use HTTPS, and configure production cookie security before deployment.
- Assignment uploads are stored in SQLite as Base64 data and limited to 6 MB per file. For a production-scale deployment, use private object storage and database metadata instead.
- Google sign-in remains optional and requires a valid `GOOGLE_CLIENT_ID` in `.env`.


### University logo on the authentication screen
The authentication screen displays `public/assets/kyungsung-university-logo.png` and uses email/password registration and sign-in. The Google sign-in button has been removed.
