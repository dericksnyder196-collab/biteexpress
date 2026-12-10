const bcrypt = require("bcrypt");
const QRCode = require("qrcode");
const { generateSecret, generateURI, verify } = require("otplib");
const User = require("../models/User");
const {
  normalizeRwandaPhone,
  normalizeEmail,
  getClientIp,
} = require("../middlewares/authSecurity");

const SALT_ROUNDS = 12;
const ISSUER_NAME = "BiteExpress";
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const SUPPORTED_LANGS = new Set(["en", "rw", "fr"]);

// Precomputed dummy hash so missing-user logins take the same CPU time as real comparisons
const DUMMY_BCRYPT_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu6U3d9b8R4s/kE.J7w5z9v0Q2m4n6p8K";

const COMMON_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "password",
  "password1",
  "password123",
  "qwerty123",
  "11111111",
  "00000000",
  "iloveyou",
  "admin123",
  "welcome1",
  "biteexpress",
  "rwanda123",
  "kigali123",
]);

function parseIdentifier(rawIdentifier) {
  if (typeof rawIdentifier !== "string") return null;
  const trimmed = rawIdentifier.trim();
  if (!trimmed) return null;

  const email = normalizeEmail(trimmed);
  if (email) {
    return { type: "email", value: email, display: trimmed };
  }

  const phone = normalizeRwandaPhone(trimmed);
  if (phone) {
    return { type: "phone", value: phone, display: trimmed };
  }

  return null;
}

function getSafeLanguage(rawLang, fallback = "en") {
  if (typeof rawLang === "string" && SUPPORTED_LANGS.has(rawLang.toLowerCase())) {
    return rawLang.toLowerCase();
  }
  return fallback;
}

async function safeAuditLog(payload) {
  try {
    if (typeof User.logAuthEvent === "function") {
      await User.logAuthEvent(payload);
    }
  } catch (err) {
    console.error("Audit log warning:", err.message);
  }
}

function finalizeSessionLogin(req, res, next, user, options = {}) {
  const { rememberMe = false } = options;
  const rawReturnTo = req.session.returnTo;
  const safeReturnTo =
    rawReturnTo &&
    rawReturnTo.startsWith("/") &&
    !rawReturnTo.startsWith("//") &&
    !rawReturnTo.startsWith("/auth")
      ? rawReturnTo
      : null;

  const redirectTarget =
    safeReturnTo || (user.role === "admin" ? "/admin/dashboard" : "/");

  const existingCart = Array.isArray(req.session.cart) ? req.session.cart : [];

  req.session.regenerate(async (err) => {
    if (err) return next(err);

    req.session.user = {
      id: user.id,
      fullName: user.full_name,
      email: user.email || null,
      phone: user.phone_e164 || null,
      role: user.role,
      language: user.language || "en",
    };
    req.session.cart = existingCart;

    if (rememberMe) {
      req.session.cookie.maxAge = 1000 * 60 * 60 * 24 * 30; // 30 days
    } else {
      req.session.cookie.expires = false; // Session-only until browser closes
    }

    try {
      if (typeof User.registerDeviceSession === "function") {
        await User.registerDeviceSession({
          userId: user.id,
          sessionId: req.sessionID,
          userAgent: req.get("user-agent") || "Unknown device",
          ipAddress: getClientIp(req),
        });
      }
    } catch (deviceErr) {
      console.error("Device session warning:", deviceErr.message);
    }

    return res.redirect(redirectTarget);
  });
}

const authController = {
  renderLogin(req, res) {
    if (req.session && req.session.user) {
      return res.redirect("/");
    }
    const lang = getSafeLanguage(req.query.lang);
    res.render("auth/login", {
      title: "Sign In | BiteExpress",
      error: null,
      success: req.query.reset === "1" ? "Password updated. Sign in with your new password." : null,
      lang,
      formData: { identifier: "", rememberMe: false },
    });
  },

  async login(req, res, next) {
    try {
      const rawIdentifier =
        typeof req.body.identifier === "string"
          ? req.body.identifier
          : typeof req.body.email === "string"
          ? req.body.email
          : "";
      const password = typeof req.body.password === "string" ? req.body.password : "";
      const rememberMe = req.body.rememberMe === "on" || req.body.rememberMe === "true";
      const lang = getSafeLanguage(req.body.lang);
      const ipAddress = getClientIp(req);
      const userAgent = req.get("user-agent") || "";

      if (!rawIdentifier.trim() || !password) {
        return res.status(400).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: "Please enter your email or phone number and password.",
          success: null,
          lang,
          formData: { identifier: rawIdentifier, rememberMe },
        });
      }

      const parsed = parseIdentifier(rawIdentifier);
      if (!parsed) {
        await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
        await safeAuditLog({
          userId: null,
          identifierAttempted: rawIdentifier.slice(0, 120),
          eventType: "login_invalid_identifier",
          success: false,
          ipAddress,
          userAgent,
        });
        return res.status(401).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: "Invalid email/phone or password.",
          success: null,
          lang,
          formData: { identifier: rawIdentifier, rememberMe },
        });
      }

      const user =
        parsed.type === "email"
          ? await User.findByEmail(parsed.value)
          : await User.findByPhone(parsed.value);

      // Check active account lockout before comparing password
      if (user && user.lockout_until && new Date(user.lockout_until) > new Date()) {
        await safeAuditLog({
          userId: user.id,
          identifierAttempted: parsed.value,
          eventType: "login_blocked_lockout",
          success: false,
          ipAddress,
          userAgent,
        });
        return res.status(423).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: `Too many failed attempts. Account temporarily locked for ${LOCKOUT_MINUTES} minutes.`,
          success: null,
          lang,
          formData: { identifier: rawIdentifier, rememberMe },
        });
      }

      // Enforce 72-byte limit matching bcrypt specification
      const withinByteLimit = Buffer.byteLength(password, "utf8") <= 72;
      const hashToVerify =
        user && user.password_hash ? user.password_hash : DUMMY_BCRYPT_HASH;
      const isMatch = withinByteLimit
        ? await bcrypt.compare(password, hashToVerify)
        : false;

      if (!user || !user.password_hash || !isMatch) {
        if (user && typeof User.recordFailedLogin === "function") {
          await User.recordFailedLogin(user.id, {
            maxAttempts: MAX_FAILED_ATTEMPTS,
            lockoutMinutes: LOCKOUT_MINUTES,
          });
        }
        await safeAuditLog({
          userId: user ? user.id : null,
          identifierAttempted: parsed.value,
          eventType: "login_failed",
          success: false,
          ipAddress,
          userAgent,
        });
        return res.status(401).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: "Invalid email/phone or password.",
          success: null,
          lang,
          formData: { identifier: rawIdentifier, rememberMe },
        });
      }

      if (typeof User.resetFailedLogins === "function") {
        await User.resetFailedLogins(user.id);
      }

      await safeAuditLog({
        userId: user.id,
        identifierAttempted: parsed.value,
        eventType: "login_password_verified",
        success: true,
        ipAddress,
        userAgent,
      });

      // Require 2FA for admins or any customer who enabled TOTP
      if (user.role === "admin" || user.totp_enabled) {
        req.session.pending2fa = {
          userId: user.id,
          role: user.role,
          email: user.email || user.phone_e164,
          fullName: user.full_name,
          rememberMe,
        };

        if (!user.totp_enabled || !user.totp_secret) {
          return res.redirect("/auth/2fa/setup");
        }
        return res.redirect("/auth/2fa/verify");
      }

      return finalizeSessionLogin(req, res, next, user, { rememberMe });
    } catch (err) {
      next(err);
    }
  },

  async render2faSetup(req, res, next) {
    try {
      const pending = req.session && req.session.pending2fa;
      if (!pending) {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user) {
        return res.redirect("/auth/login");
      }

      let secret = user.totp_secret;
      if (!secret) {
        secret = generateSecret();
        await User.setTotpSecret(user.id, secret);
      }

      const otpauthUri = generateURI({
        issuer: ISSUER_NAME,
        label: user.email || user.phone_e164,
        secret,
      });

      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

      res.render("auth/twoFactorSetup", {
        title: "Set Up Authenticator | BiteExpress",
        qrCodeDataUrl,
        secret,
        error: null,
      });
    } catch (err) {
      next(err);
    }
  },

  async confirm2faSetup(req, res, next) {
    try {
      const pending = req.session && req.session.pending2fa;
      if (!pending) {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user || !user.totp_secret) {
        return res.redirect("/auth/2fa/setup");
      }

      const cleanCode =
        typeof req.body.token === "string" ? req.body.token.replace(/\s+/g, "") : "";
      if (!/^\d{6}$/.test(cleanCode)) {
        const otpauthUri = generateURI({
          issuer: ISSUER_NAME,
          label: user.email || user.phone_e164,
          secret: user.totp_secret,
        });
        const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

        return res.status(400).render("auth/twoFactorSetup", {
          title: "Set Up Authenticator | BiteExpress",
          qrCodeDataUrl,
          secret: user.totp_secret,
          error: "Enter a valid 6-digit code from your authenticator app.",
        });
      }

      const result = await verify({
        secret: user.totp_secret,
        token: cleanCode,
      });

      const isValid =
        typeof result === "boolean" ? result : Boolean(result && result.valid);
      if (!isValid) {
        const otpauthUri = generateURI({
          issuer: ISSUER_NAME,
          label: user.email || user.phone_e164,
          secret: user.totp_secret,
        });
        const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

        return res.status(401).render("auth/twoFactorSetup", {
          title: "Set Up Authenticator | BiteExpress",
          qrCodeDataUrl,
          secret: user.totp_secret,
          error: "Invalid verification code. Check your phone clock and try again.",
        });
      }

      await User.enableTotp(user.id);
      const rememberMe = Boolean(pending.rememberMe);
      delete req.session.pending2fa;

      return finalizeSessionLogin(req, res, next, user, { rememberMe });
    } catch (err) {
      next(err);
    }
  },

  render2faVerify(req, res) {
    const pending = req.session && req.session.pending2fa;
    if (!pending) {
      return res.redirect("/auth/login");
    }

    res.render("auth/twoFactorVerify", {
      title: "Two-Factor Verification | BiteExpress",
      error: null,
    });
  },

  async verify2faLogin(req, res, next) {
    try {
      const pending = req.session && req.session.pending2fa;
      if (!pending) {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user || !user.totp_secret || !user.totp_enabled) {
        return res.redirect("/auth/2fa/setup");
      }

      const cleanCode =
        typeof req.body.token === "string" ? req.body.token.replace(/\s+/g, "") : "";
      if (!/^\d{6}$/.test(cleanCode)) {
        return res.status(400).render("auth/twoFactorVerify", {
          title: "Two-Factor Verification | BiteExpress",
          error: "Please enter the 6-digit code from your authenticator app.",
        });
      }

      const result = await verify({
        secret: user.totp_secret,
        token: cleanCode,
      });

      const isValid =
        typeof result === "boolean" ? result : Boolean(result && result.valid);
      if (!isValid) {
        await safeAuditLog({
          userId: user.id,
          identifierAttempted: user.email || user.phone_e164,
          eventType: "login_2fa_failed",
          success: false,
          ipAddress: getClientIp(req),
          userAgent: req.get("user-agent") || "",
        });
        return res.status(401).render("auth/twoFactorVerify", {
          title: "Two-Factor Verification | BiteExpress",
          error: "Invalid or expired code. Enter the current 6-digit code.",
        });
      }

      const rememberMe = Boolean(pending.rememberMe);
      delete req.session.pending2fa;
      return finalizeSessionLogin(req, res, next, user, { rememberMe });
    } catch (err) {
      next(err);
    }
  },

  renderRegister(req, res) {
    if (req.session && req.session.user) {
      return res.redirect("/");
    }
    const lang = getSafeLanguage(req.query.lang);
    res.render("auth/register", {
      title: "Create Account | BiteExpress",
      error: null,
      lang,
      formData: {
        fullName: "",
        identifier: "",
        referralCode: "",
        acceptTerms: false,
      },
    });
  },

  async register(req, res, next) {
    try {
      const {
        fullName,
        identifier,
        email,
        password,
        confirmPassword,
        referralCode,
        acceptTerms,
      } = req.body;

      const lang = getSafeLanguage(req.body.lang);
      const cleanName = typeof fullName === "string" ? fullName.trim() : "";
      const rawIdentifier =
        typeof identifier === "string"
          ? identifier.trim()
          : typeof email === "string"
          ? email.trim()
          : "";
      const cleanReferral =
        typeof referralCode === "string"
          ? referralCode.trim().toUpperCase().slice(0, 32)
          : "";
      const agreedToTerms = acceptTerms === "on" || acceptTerms === "true";

      const formData = {
        fullName: cleanName,
        identifier: rawIdentifier,
        referralCode: cleanReferral,
        acceptTerms: agreedToTerms,
      };

      if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Full name must be between 2 and 100 characters.",
          lang,
          formData,
        });
      }

      const parsed = parseIdentifier(rawIdentifier);
      if (!parsed) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error:
            "Enter a valid email address or Rwandan phone number (e.g. 078XXXXXXX or +25078XXXXXXX).",
          lang,
          formData,
        });
      }

      if (typeof password !== "string" || password.length < 10) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Password must be at least 10 characters long.",
          lang,
          formData,
        });
      }

      if (Buffer.byteLength(password, "utf8") > 72) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Password cannot exceed 72 characters.",
          lang,
          formData,
        });
      }

      if (COMMON_PASSWORDS.has(password.toLowerCase())) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "That password is too common. Choose a longer passphrase.",
          lang,
          formData,
        });
      }

      if (password !== confirmPassword) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Passwords do not match.",
          lang,
          formData,
        });
      }

      if (!agreedToTerms) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "You must accept the Terms of Service and Privacy Policy.",
          lang,
          formData,
        });
      }

      const existingUser =
        parsed.type === "email"
          ? await User.findByEmail(parsed.value)
          : await User.findByPhone(parsed.value);

      if (existingUser) {
        return res.status(409).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Unable to create an account with those details. Try signing in instead.",
          lang,
          formData,
        });
      }

      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

      const newUser = await User.create({
        fullName: cleanName,
        email: parsed.type === "email" ? parsed.value : null,
        phoneE164: parsed.type === "phone" ? parsed.value : null,
        passwordHash,
        role: "customer",
        language: lang,
        referralCode: cleanReferral || null,
      });

      await safeAuditLog({
        userId: newUser.id,
        identifierAttempted: parsed.value,
        eventType: "register_success",
        success: true,
        ipAddress: getClientIp(req),
        userAgent: req.get("user-agent") || "",
      });

      return finalizeSessionLogin(req, res, next, newUser, { rememberMe: false });
    } catch (err) {
      next(err);
    }
  },

  async logout(req, res, next) {
    if (!req.session) {
      return res.redirect("/auth/login");
    }
    const sid = req.sessionID;
    req.session.destroy(async (err) => {
      if (err) return next(err);
      try {
        if (typeof User.revokeDeviceSession === "function") {
          await User.revokeDeviceSession(sid);
        }
      } catch (revokeErr) {
        console.error("Session revoke warning:", revokeErr.message);
      }
      res.clearCookie("biteexpress.sid");
      return res.redirect("/auth/login");
    });
  },

  async logoutAllDevices(req, res, next) {
    try {
      if (!req.session || !req.session.user) {
        return res.redirect("/auth/login");
      }
      const userId = req.session.user.id;
      if (typeof User.revokeAllDeviceSessions === "function") {
        await User.revokeAllDeviceSessions(userId);
      }
      req.session.destroy((err) => {
        if (err) return next(err);
        res.clearCookie("biteexpress.sid");
        return res.redirect("/auth/login");
      });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = authController;