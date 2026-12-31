import { inject } from "vitest";

// Every test file talks to this run's own database, through the same limited logins as the website.
Object.assign(process.env, { DATABASE_URL: inject("web"), AUTH_DATABASE_URL: inject("auth"), STAFF_DATABASE_URL: inject("staff"), PLATFORM_DATABASE_URL: inject("platform"), APP_URL: "http://localhost:5173", AUTH_SECRET: "test-only", MESSAGES: "local", PAYMENTS: "local", MEDIA_DIR: ".data/test-media" });
