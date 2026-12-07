const db = require("../config/db");

const FoodItem = {
  async getAll({ category = null, onlyAvailable = false } = {}) {
    const conditions = [];
    const values = [];

    if (category && category.toLowerCase() !== "all") {
      values.push(category);
      conditions.push(`LOWER(category) = LOWER($${values.length})`);
    }

    if (onlyAvailable) {
      conditions.push(`is_available = TRUE`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const query = `
      SELECT id, name, description, price, category, image_url, image_public_id, is_available, created_at
      FROM food_items
      ${whereClause}
      ORDER BY created_at DESC, id DESC
    `;

    const { rows } = await db.query(query, values);
    return rows;
  },

  async getCategories() {
    const query = `
      SELECT DISTINCT category
      FROM food_items
      ORDER BY category ASC
    `;
    const { rows } = await db.query(query);
    return rows.map((row) => row.category);
  },

  async getById(id) {
    const query = `
      SELECT id, name, description, price, category, image_url, image_public_id, is_available, created_at
      FROM food_items
      WHERE id = $1
      LIMIT 1
    `;
    const { rows } = await db.query(query, [id]);
    return rows[0] || null;
  },

  async create({
    name,
    description = "",
    price,
    category = "Main",
    imageUrl,
    imagePublicId = null,
    isAvailable = true,
  }) {
    const query = `
      INSERT INTO food_items (name, description, price, category, image_url, image_public_id, is_available)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      RETURNING id, name, description, price, category, image_url, image_public_id, is_available, created_at
    `;
    const values = [
      name.trim(),
      description.trim(),
      Number(price),
      category.trim() || "Main",
      imageUrl,
      imagePublicId,
      Boolean(isAvailable),
    ];
    const { rows } = await db.query(query, values);
    return rows[0];
  },

  async update(id, { name, description, price, category, imageUrl, imagePublicId, isAvailable }) {
    const query = `
      UPDATE food_items
      SET
        name = COALESCE($1, name),
        description = COALESCE($2, description),
        price = COALESCE($3, price),
        category = COALESCE($4, category),
        image_url = COALESCE($5, image_url),
        image_public_id = COALESCE($6, image_public_id),
        is_available = COALESCE($7, is_available)
      WHERE id = $8
      RETURNING id, name, description, price, category, image_url, image_public_id, is_available, created_at
    `;
    const values = [
      name !== undefined ? name.trim() : null,
      description !== undefined ? description.trim() : null,
      price !== undefined ? Number(price) : null,
      category !== undefined ? category.trim() : null,
      imageUrl !== undefined ? imageUrl : null,
      imagePublicId !== undefined ? imagePublicId : null,
      isAvailable !== undefined ? Boolean(isAvailable) : null,
      id,
    ];
    const { rows } = await db.query(query, values);
    return rows[0] || null;
  },

  async delete(id) {
    const query = `
      DELETE FROM food_items
      WHERE id = $1
      RETURNING id, name, image_url, image_public_id
    `;
    const { rows } = await db.query(query, [id]);
    return rows[0] || null;
  },
};

module.exports = FoodItem;