const db = require("../config/db");

const USER_SELECT_FIELDS = `
  id,
  full_name,
  email,
  phone_e164,
  password_hash,
  role,
  language,
  referral_code,
  is_email_verified,
  is_phone_verified,
  totp_secret,
  totp_enabled,
  failed_login_count,
  lockout_until,
  last_login_at,
  password_changed_at,
  created_at
`;

function summarizeUserAgent(ua = "") {
  if (!ua) return "Unknown Device";
  const browser = /Edg/i.test(ua)
    ? "Edge"
    : /Chrome/i.test(ua)
    ? "Chrome"
    : /Firefox/i.test(ua)
    ? "Firefox"
    : /Safari/i.test(ua)
    ? "Safari"
    : "Browser";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad/i.test(ua)
    ? "iOS"
    : /Windows/i.test(ua)
    ? "Windows"
    : /Mac OS/i.test(ua)
    ? "macOS"
    : /Linux/i.test(ua)
    ? "Linux"
    : "Device";
  return `${browser} on ${os}`;
}

const User = {
  async create({
    fullName,
    email = null,
    phoneE164 = null,
    passwordHash = null,
    role = "customer",
    language = "en",
    referralCode = null,
  }) {
    const cleanEmail = email ? email.toLowerCase().trim() : null;
    const cleanPhone = phoneE164 ? phoneE164.trim() : null;
    const cleanReferral = referralCode ? referralCode.trim().toUpperCase() : null;

    const query = `
      INSERT INTO users (
        full_name,
        email,
        phone_e164,
        password_hash,
        role,
        language,
        referral_code
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING ${USER_SELECT_FIELDS}
    `;
    const values = [
      fullName.trim(),
      cleanEmail,
      cleanPhone,
      passwordHash,
      role,
      language,
      cleanReferral,
    ];
    const { rows } = await db.query(query, values);
    return rows[0];
  },

  async findByEmail(email) {
    if (!email) return null;
    const query = `
      SELECT ${USER_SELECT_FIELDS}
      FROM users
      WHERE email = $1
      LIMIT 1
    `;
    const { rows } = await db.query(query, [email.toLowerCase().trim()]);
    return rows[0] || null;
  },

  async findByPhone(phoneE164) {
    if (!phoneE164) return null;
    const query = `
      SELECT ${USER_SELECT_FIELDS}
      FROM users
      WHERE phone_e164 = $1
      LIMIT 1
    `;
    const { rows } = await db.query(query, [phoneE164.trim()]);
    return rows[0] || null;
  },

  async findById(id) {
    const query = `
      SELECT ${USER_SELECT_FIELDS}
      FROM users
      WHERE id = $1
      LIMIT 1
    `;
    const { rows } = await db.query(query, [id]);
    return rows[0] || null;
  },

  async setTotpSecret(userId, totpSecret) {
    const query = `
      UPDATE users
      SET totp_secret = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id, totp_enabled
    `;
    const { rows } = await db.query(query, [totpSecret, userId]);
    return rows[0] || null;
  },

  async enableTotp(userId) {
    const query = `
      UPDATE users
      SET totp_enabled = TRUE, updated_at = NOW()
      WHERE id = $1
      RETURNING id, totp_enabled
    `;
    const { rows } = await db.query(query, [userId]);
    return rows[0] || null;
  },

  async recordFailedLogin(userId, { maxAttempts = 5, lockoutMinutes = 15 } = {}) {
    const query = `
      UPDATE users
      SET
        failed_login_count = failed_login_count + 1,
        lockout_until = CASE
          WHEN failed_login_count + 1 >= $2
            THEN NOW() + ($3 || ' minutes')::interval
          ELSE lockout_until
        END,
        updated_at = NOW()
      WHERE id = $1
      RETURNING failed_login_count, lockout_until
    `;
    const { rows } = await db.query(query, [userId, maxAttempts, String(lockoutMinutes)]);
    return rows[0] || null;
  },

  async resetFailedLogins(userId) {
    const query = `
      UPDATE users
      SET
        failed_login_count = 0,
        lockout_until = NULL,
        last_login_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
    `;
    await db.query(query, [userId]);
  },

  async updatePassword(userId, newPasswordHash) {
    const query = `
      UPDATE users
      SET
        password_hash = $1,
        failed_login_count = 0,
        lockout_until = NULL,
        password_changed_at = NOW(),
        updated_at = NOW()
      WHERE id = $2
      RETURNING id, email, phone_e164
    `;
    const { rows } = await db.query(query, [newPasswordHash, userId]);
    return rows[0] || null;
  },

  async markVerified(userId, channel) {
    const column = channel === "phone" ? "is_phone_verified" : "is_email_verified";
    const query = `
      UPDATE users
      SET ${column} = TRUE, updated_at = NOW()
      WHERE id = $1
      RETURNING id, is_email_verified, is_phone_verified
    `;
    const { rows } = await db.query(query, [userId]);
    return rows[0] || null;
  },

  // Single-use OTP & password-reset challenges (only SHA-256 token_hash stored)
  async createAuthChallenge({
    userId = null,
    channel,
    destination,
    tokenHash,
    ttlMinutes = 10,
    maxAttempts = 5,
  }) {
    // Invalidate older unconsumed challenges for the same channel + destination
    await db.query(
      `
        UPDATE auth_challenges
        SET consumed_at = NOW()
        WHERE channel = $1 AND destination = $2 AND consumed_at IS NULL
      `,
      [channel, destination]
    );

    const query = `
      INSERT INTO auth_challenges (
        user_id,
        channel,
        destination,
        token_hash,
        max_attempts,
        expires_at
      )
      VALUES ($1, $2, $3, $4, $5, NOW() + ($6 || ' minutes')::interval)
      RETURNING id, expires_at
    `;
    const { rows } = await db.query(query, [
      userId,
      channel,
      destination,
      tokenHash,
      maxAttempts,
      String(ttlMinutes),
    ]);
    return rows[0];
  },

  async verifyAndConsumeChallenge({ channel, destination, tokenHash }) {
    const findQuery = `
      SELECT id, user_id, token_hash, attempts, max_attempts
      FROM auth_challenges
      WHERE channel = $1
        AND destination = $2
        AND consumed_at IS NULL
        AND expires_at > NOW()
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const { rows } = await db.query(findQuery, [channel, destination]);
    const challenge = rows[0];
    if (!challenge) return { valid: false, reason: "expired_or_missing" };

    if (challenge.attempts >= challenge.max_attempts) {
      await db.query(`UPDATE auth_challenges SET consumed_at = NOW() WHERE id = $1`, [
        challenge.id,
      ]);
      return { valid: false, reason: "too_many_attempts" };
    }

    if (challenge.token_hash !== tokenHash) {
      await db.query(
        `UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = $1`,
        [challenge.id]
      );
      return { valid: false, reason: "invalid_code" };
    }

    await db.query(`UPDATE auth_challenges SET consumed_at = NOW() WHERE id = $1`, [
      challenge.id,
    ]);
    return { valid: true, userId: challenge.user_id };
  },

  // Active device/session tracking + "Logout from all devices"
  async registerDeviceSession({ userId, sessionId, userAgent, ipAddress }) {
    const label = summarizeUserAgent(userAgent);
    const query = `
      INSERT INTO user_devices (user_id, session_id, device_label, user_agent, ip_address)
      VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (session_id)
      DO UPDATE SET last_active_at = NOW(), revoked_at = NULL
    `;
    await db.query(query, [userId, sessionId, label, userAgent, ipAddress || null]);
  },

  async isDeviceSessionActive(sessionId) {
    const query = `
      SELECT 1
      FROM user_devices
      WHERE session_id = $1 AND revoked_at IS NULL
      LIMIT 1
    `;
    const { rows } = await db.query(query, [sessionId]);
    return rows.length > 0;
  },

  async revokeDeviceSession(sessionId) {
    await db.query(
      `UPDATE user_devices SET revoked_at = NOW() WHERE session_id = $1`,
      [sessionId]
    );
  },

  async revokeAllDeviceSessions(userId) {
    await db.query(
      `UPDATE user_devices SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
      [userId]
    );
  },

  async getActiveDevices(userId) {
    const query = `
      SELECT id, session_id, device_label, ip_address, last_active_at, created_at
      FROM user_devices
      WHERE user_id = $1 AND revoked_at IS NULL
      ORDER BY last_active_at DESC
    `;
    const { rows } = await db.query(query, [userId]);
    return rows;
  },

  // Security & compliance audit logging (never logs passwords or raw tokens)
  async logAuthEvent({
    userId = null,
    identifierAttempted = null,
    eventType,
    success = false,
    ipAddress = null,
    userAgent = null,
    metadata = {},
  }) {
    const query = `
      INSERT INTO auth_audit_logs (
        user_id,
        identifier_attempted,
        event_type,
        success,
        ip_address,
        user_agent,
        metadata
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
    `;
    await db.query(query, [
      userId,
      identifierAttempted,
      eventType,
      success,
      ipAddress || null,
      userAgent,
      JSON.stringify(metadata),
    ]);
  },
};

module.exports = User;