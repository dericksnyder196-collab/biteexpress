const bcrypt = require("bcrypt");
const QRCode = require("qrcode");
const { generateSecret, generateURI, verify } = require("otplib");
const User = require("../models/User");

const SALT_ROUNDS = 12;
const ISSUER_NAME = "BiteExpress";

function finalizeSessionLogin(req, res, next, user) {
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

  req.session.regenerate((err) => {
    if (err) return next(err);

    req.session.user = {
      id: user.id,
      fullName: user.full_name,
      email: user.email,
      role: user.role,
    };
    req.session.cart = existingCart;

    return res.redirect(redirectTarget);
  });
}

const authController = {
  renderLogin(req, res) {
    if (req.session && req.session.user) {
      return res.redirect("/");
    }
    res.render("auth/login", {
      title: "Sign In | BiteExpress",
      error: null,
      formData: { email: "" },
    });
  },

  async login(req, res, next) {
    try {
      const { email, password } = req.body;

      if (!email || !password || typeof email !== "string" || typeof password !== "string") {
        return res.status(400).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: "Please enter both your email and password.",
          formData: { email: email || "" },
        });
      }

      const user = await User.findByEmail(email);
      const isMatch = user ? await bcrypt.compare(password, user.password_hash) : false;

      if (!user || !isMatch) {
        return res.status(401).render("auth/login", {
          title: "Sign In | BiteExpress",
          error: "Invalid email or password.",
          formData: { email },
        });
      }

      // Admin accounts require Google Authenticator (TOTP)
      if (user.role === "admin") {
        req.session.pending2fa = {
          userId: user.id,
          role: user.role,
          email: user.email,
          fullName: user.full_name,
        };

        if (!user.totp_enabled || !user.totp_secret) {
          return res.redirect("/auth/2fa/setup");
        }
        return res.redirect("/auth/2fa/verify");
      }

      return finalizeSessionLogin(req, res, next, user);
    } catch (err) {
      next(err);
    }
  },

  async render2faSetup(req, res, next) {
    try {
      const pending = req.session && req.session.pending2fa;
      if (!pending || pending.role !== "admin") {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user || user.role !== "admin") {
        return res.redirect("/auth/login");
      }

      let secret = user.totp_secret;
      if (!secret) {
        secret = generateSecret();
        await User.setTotpSecret(user.id, secret);
      }

      const otpauthUri = generateURI({
        issuer: ISSUER_NAME,
        label: user.email,
        secret,
      });

      const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

      res.render("auth/twoFactorSetup", {
        title: "Set Up Google Authenticator | BiteExpress",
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
      if (!pending || pending.role !== "admin") {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user || !user.totp_secret) {
        return res.redirect("/auth/2fa/setup");
      }

      const cleanCode = typeof req.body.token === "string" ? req.body.token.replace(/\s+/g, "") : "";
      if (!/^\d{6}$/.test(cleanCode)) {
        const otpauthUri = generateURI({
          issuer: ISSUER_NAME,
          label: user.email,
          secret: user.totp_secret,
        });
        const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

        return res.status(400).render("auth/twoFactorSetup", {
          title: "Set Up Google Authenticator | BiteExpress",
          qrCodeDataUrl,
          secret: user.totp_secret,
          error: "Enter a valid 6-digit code from Google Authenticator.",
        });
      }

      const result = await verify({
        secret: user.totp_secret,
        token: cleanCode,
      });

      const isValid = typeof result === "boolean" ? result : Boolean(result && result.valid);
      if (!isValid) {
        const otpauthUri = generateURI({
          issuer: ISSUER_NAME,
          label: user.email,
          secret: user.totp_secret,
        });
        const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri);

        return res.status(401).render("auth/twoFactorSetup", {
          title: "Set Up Google Authenticator | BiteExpress",
          qrCodeDataUrl,
          secret: user.totp_secret,
          error: "Invalid verification code. Check your phone clock and try again.",
        });
      }

      await User.enableTotp(user.id);
      delete req.session.pending2fa;

      return finalizeSessionLogin(req, res, next, user);
    } catch (err) {
      next(err);
    }
  },

  render2faVerify(req, res) {
    const pending = req.session && req.session.pending2fa;
    if (!pending || pending.role !== "admin") {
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
      if (!pending || pending.role !== "admin") {
        return res.redirect("/auth/login");
      }

      const user = await User.findById(pending.userId);
      if (!user || !user.totp_secret || !user.totp_enabled) {
        return res.redirect("/auth/2fa/setup");
      }

      const cleanCode = typeof req.body.token === "string" ? req.body.token.replace(/\s+/g, "") : "";
      if (!/^\d{6}$/.test(cleanCode)) {
        return res.status(400).render("auth/twoFactorVerify", {
          title: "Two-Factor Verification | BiteExpress",
          error: "Please enter the 6-digit code from Google Authenticator.",
        });
      }

      const result = await verify({
        secret: user.totp_secret,
        token: cleanCode,
      });

      const isValid = typeof result === "boolean" ? result : Boolean(result && result.valid);
      if (!isValid) {
        return res.status(401).render("auth/twoFactorVerify", {
          title: "Two-Factor Verification | BiteExpress",
          error: "Invalid or expired code. Enter the current 6-digit code.",
        });
      }

      delete req.session.pending2fa;
      return finalizeSessionLogin(req, res, next, user);
    } catch (err) {
      next(err);
    }
  },

  renderRegister(req, res) {
    if (req.session && req.session.user) {
      return res.redirect("/");
    }
    res.render("auth/register", {
      title: "Create Account | BiteExpress",
      error: null,
      formData: { fullName: "", email: "" },
    });
  },

  async register(req, res, next) {
    try {
      const { fullName, email, password, confirmPassword } = req.body;

      const cleanName = typeof fullName === "string" ? fullName.trim() : "";
      const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

      if (!cleanName || cleanName.length < 2 || cleanName.length > 100) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Full name must be between 2 and 100 characters.",
          formData: { fullName: cleanName, email: cleanEmail },
        });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!cleanEmail || !emailRegex.test(cleanEmail)) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Please provide a valid email address.",
          formData: { fullName: cleanName, email: cleanEmail },
        });
      }

      if (typeof password !== "string" || password.length < 8) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Password must be at least 8 characters long.",
          formData: { fullName: cleanName, email: cleanEmail },
        });
      }

      if (password !== confirmPassword) {
        return res.status(400).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Passwords do not match.",
          formData: { fullName: cleanName, email: cleanEmail },
        });
      }

      const existingUser = await User.findByEmail(cleanEmail);
      if (existingUser) {
        return res.status(409).render("auth/register", {
          title: "Create Account | BiteExpress",
          error: "Unable to create account with that email address.",
          formData: { fullName: cleanName, email: cleanEmail },
        });
      }

      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

      const newUser = await User.create({
        fullName: cleanName,
        email: cleanEmail,
        passwordHash,
        role: "customer",
      });

      return finalizeSessionLogin(req, res, next, newUser);
    } catch (err) {
      next(err);
    }
  },

  logout(req, res, next) {
    if (!req.session) {
      return res.redirect("/auth/login");
    }
    req.session.destroy((err) => {
      if (err) return next(err);
      res.clearCookie("biteexpress.sid");
      return res.redirect("/auth/login");
    });
  },
};

module.exports = authController;