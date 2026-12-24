// Settings from environment variables. Secrets are read only here, on the
// server, and never sent to a browser.

const env = (k, d = "") => (process.env[k] ?? d).trim();

export const config = {
  adminEmail: env("ADMIN_EMAIL").toLowerCase(),
  sessionSecret: env("SESSION_SECRET"),
  codeSecret: env("CODE_SECRET"),
  // Where admin requests may come from (checked against the Origin header)
  origins: env("ALLOWED_ORIGINS", "https://www.charlestoriola.com,https://charlestoriola.com")
    .split(",").map((s) => s.trim()).filter(Boolean),
  firebase: {
    projectId: env("FIREBASE_PROJECT_ID"),
    clientEmail: env("FIREBASE_CLIENT_EMAIL"),
    // Accept the key as copied from the JSON file: with or without the quotes,
    // with literal \n or real line breaks
    privateKey: env("FIREBASE_PRIVATE_KEY").replace(/^"+|"+,?$/g, "").replace(/\\n/g, "\n").replace(/\r/g, ""),
  },
  resendKey: env("RESEND_API_KEY"),
  emailFrom: env("EMAIL_FROM", "Backstage <hello@charlestoriola.com>"),
  github: { token: env("GITHUB_TOKEN"), repo: env("GITHUB_REPO"), branch: env("GITHUB_BRANCH"),
    // optional, read-only, all repos: lets Launchpad see private repos too
    readToken: env("GITHUB_READ_TOKEN") },
  githubDriver: env("GITHUB_DRIVER", "github"),
  cronSecret: env("CRON_SECRET"),
  // "memory" and "console" are for local development and tests only
  dbDriver: env("DB_DRIVER", "firestore"),
  emailDriver: env("EMAIL_DRIVER", "resend"),
  secureCookies: env("INSECURE_COOKIES") !== "1",
};

export const SESSION_DAYS = 7;
export const CODE_MINUTES = 10;
export const CODE_ATTEMPTS = 5;

export function requireSecrets() {
  const missing = [];
  if (!config.adminEmail) missing.push("ADMIN_EMAIL");
  if (config.sessionSecret.length < 32) missing.push("SESSION_SECRET");
  if (config.codeSecret.length < 32) missing.push("CODE_SECRET");
  if (missing.length) throw new HttpError(500, "Backstage isn't set up yet (" + missing.join(", ") + ").");
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
