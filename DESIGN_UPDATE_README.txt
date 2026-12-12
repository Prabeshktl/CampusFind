CAMPUSFIND — DESIGN UPDATE

This package contains a visual refinement of the CampusFind university portal.
It keeps the existing vanilla HTML/CSS/JavaScript app structure and API routes.

INSTALL WITHOUT REPLACING YOUR DATABASE:
1. Stop the server with Ctrl+C.
2. Back up your existing CampusFind/public folder.
3. Copy the contents of this package's CampusFind/public folder into your existing project's public folder.
4. Keep your existing campusfind.db, .env, server.js, package.json and node_modules.
5. Restart with: npm start
6. Open: http://localhost:3000

The update focuses on the dashboard's visual styling, spacing, typography,
sidebar, cards, hero, forms and responsive states. It does not intentionally
change authentication, assignment, timetable, database or Kakao Map logic.
