const crypto = require("crypto");

// Normalizes Rwandan numbers (e.g. 078..., 079..., 072..., 073..., 25078...) to +2507XXXXXXXX
function normalizeRwandaPhone(rawInput) {
  if (typeof rawInput !== "string") return null;
  const cleaned = rawInput.replace(/[\s\-().]/g, "");
  let digits = cleaned;

  if (digits.startsWith("+250")) {
    digits = digits.slice(4);
  } else if (digits.startsWith("250")) {
    digits = digits.slice(3);
  } else if (digits.startsWith("07")) {
    digits = digits.slice(1);
  } else {
    return null;
  }

  // MTN Rwanda (078, 079) and Airtel Rwanda (072, 073) mobile prefixes
  if (!/^(78|79|72|73)\d{7}$/.test(digits)) {
    return null;
  }
  return `+250${digits}`;
}

function normalizeEmail(rawInput) {
  if (typeof rawInput !== "string") return null;
  const trimmed = rawInput.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || trimmed.length > 254) {
    return null;
  }
  return trimmed;
}

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function getClientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || "0.0.0.0";
}

// Per-session CSRF token middleware (exposes res.locals.csrfToken for EJS forms)
function ensureCsrfToken(req, res, next) {
  if (!req.session) return next();
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString("hex");
  }
  res.locals.csrfToken = req.session.csrfToken;
  return next();
}

function verifyCsrfToken(req, res, next) {
  if (!req.session || !req.session.csrfToken) {
    return res.status(403).render("error", {
      title: "Session Expired | BiteExpress",
      message: "Your security session expired. Please refresh the page and try again.",
      statusCode: 403,
    });
  }

  const submittedToken =
    (req.body && typeof req.body._csrf === "string" && req.body._csrf) ||
    req.get("x-csrf-token") ||
    "";

  const expectedBuf = Buffer.from(req.session.csrfToken, "utf8");
  const submittedBuf = Buffer.from(submittedToken, "utf8");

  if (
    expectedBuf.length !== submittedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, submittedBuf)
  ) {
    return res.status(403).render("error", {
      title: "Invalid Security Token | BiteExpress",
      message: "Invalid form security token. Please refresh the page and try again.",
      statusCode: 403,
    });
  }

  return next();
}

function createRateLimiter({ windowMs, maxRequests, keyPrefix }) {
  const buckets = new Map();

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (entry.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(windowMs, 60_000));

  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (req, res, next) => {
    const now = Date.now();
    const ip = getClientIp(req);
    const key = `${keyPrefix}:${ip}`;
    let entry = buckets.get(key);

    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).render("error", {
        title: "Too Many Attempts | BiteExpress",
        message: "Too many authentication attempts. Please wait a few minutes and try again.",
        statusCode: 429,
      });
    }

    return next();
  };
}

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: "auth",
});

const otpRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 6,
  keyPrefix: "otp",
});

module.exports = {
  normalizeRwandaPhone,
  normalizeEmail,
  hashToken,
  getClientIp,
  ensureCsrfToken,
  verifyCsrfToken,
  authRateLimiter,
  otpRateLimiter,
};