const express = require("express");
const router = express.Router();
const authController = require("../controllers/authController");
const {
  ensureCsrfToken,
  verifyCsrfToken,
  authRateLimiter,
  otpRateLimiter,
} = require("../middlewares/authSecurity");

// Attach a per-session CSRF token to every auth view
router.use(ensureCsrfToken);

// GET & POST /auth/login
router.get("/login", authController.renderLogin);
router.post("/login", authRateLimiter, verifyCsrfToken, authController.login);

// GET & POST /auth/2fa/setup & /auth/2fa/verify (Authenticator TOTP)
router.get("/2fa/setup", authController.render2faSetup);
router.post("/2fa/setup", authRateLimiter, verifyCsrfToken, authController.confirm2faSetup);
router.get("/2fa/verify", authController.render2faVerify);
router.post("/2fa/verify", authRateLimiter, verifyCsrfToken, authController.verify2faLogin);

// GET & POST /auth/register
router.get("/register", authController.renderRegister);
router.post("/register", authRateLimiter, verifyCsrfToken, authController.register);

// Passwordless OTP Login (Email or Rwanda SMS)
router.get("/otp", authController.renderOtpLogin);
router.post("/otp/request", otpRateLimiter, verifyCsrfToken, authController.requestOtpLogin);
router.post("/otp/verify", authRateLimiter, verifyCsrfToken, authController.verifyOtpLogin);

// Forgot & Reset Password (single-use expiring tokens, non-enumerating response)
router.get("/forgot-password", authController.renderForgotPassword);
router.post(
  "/forgot-password",
  otpRateLimiter,
  verifyCsrfToken,
  authController.requestPasswordReset
);
router.get("/reset-password", authController.renderResetPassword);
router.post(
  "/reset-password",
  authRateLimiter,
  verifyCsrfToken,
  authController.resetPassword
);

// Guest Checkout Handoff (preserves cart and routes directly to checkout/order flow)
router.post("/guest", verifyCsrfToken, authController.continueAsGuest);

// Logout (current session & all devices)
router.get("/logout", authController.logout);
router.post("/logout", verifyCsrfToken, authController.logout);
router.post("/logout-all", verifyCsrfToken, authController.logoutAllDevices);

module.exports = router;