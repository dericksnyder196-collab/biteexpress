const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");

const authAttempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 15;

function authRateLimiter(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = authAttempts.get(ip);

  if (!record || now - record.windowStart > WINDOW_MS) {
    authAttempts.set(ip, { count: 1, windowStart: now });
    return next();
  }

  record.count += 1;
  if (record.count > MAX_ATTEMPTS) {
    return res.status(429).render("error", {
      title: "Too Many Attempts | BiteExpress",
      message: "Too many authentication attempts. Please wait 15 minutes and try again.",
      statusCode: 429,
    });
  }

  return next();
}

// GET & POST /auth/login
router.get("/login", authController.renderLogin);
router.post("/login", authRateLimiter, authController.login);

// GET & POST /auth/2fa/setup & /auth/2fa/verify (Google Authenticator TOTP)
router.get("/2fa/setup", authController.render2faSetup);
router.post("/2fa/setup", authRateLimiter, authController.confirm2faSetup);
router.get("/2fa/verify", authController.render2faVerify);
router.post("/2fa/verify", authRateLimiter, authController.verify2faLogin);

// GET & POST /auth/register
router.get("/register", authController.renderRegister);
router.post("/register", authRateLimiter, authController.register);

// GET & POST /auth/logout
router.get("/logout", authController.logout);
router.post("/logout", authController.logout);

module.exports = router;