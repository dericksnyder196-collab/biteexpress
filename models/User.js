const db = require("../config/db");

const User = {
  async create({ fullName, email, passwordHash, role = "customer" }) {
    const query = `
      INSERT INTO users (full_name, email, password_hash, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id, full_name, email, role, totp_secret, totp_enabled, created_at
    `;
    const values = [fullName.trim(), email.toLowerCase().trim(), passwordHash, role];
    const { rows } = await db.query(query, values);
    return rows[0];
  },

  async findByEmail(email) {
    const query = `
      SELECT id, full_name, email, password_hash, role, totp_secret, totp_enabled, created_at
      FROM users
      WHERE email = $1
      LIMIT 1
    `;
    const { rows } = await db.query(query, [email.toLowerCase().trim()]);
    return rows[0] || null;
  },

  async findById(id) {
    const query = `
      SELECT id, full_name, email, role, totp_secret, totp_enabled, created_at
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
      SET totp_secret = $1
      WHERE id = $2
      RETURNING id, totp_enabled
    `;
    const { rows } = await db.query(query, [totpSecret, userId]);
    return rows[0] || null;
  },

  async enableTotp(userId) {
    const query = `
      UPDATE users
      SET totp_enabled = TRUE
      WHERE id = $1
      RETURNING id, totp_enabled
    `;
    const { rows } = await db.query(query, [userId]);
    return rows[0] || null;
  },
};

module.exports = User;