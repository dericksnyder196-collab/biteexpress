const db = require("../config/db");

const Order = {
  /**
   * Creates an order + line items inside a single atomic transaction.
   * cartItems: [{ foodItemId, quantity, unitPrice }]
   */
  async createWithItems({ userId, deliveryAddress, cartItems }) {
    if (!Array.isArray(cartItems) || cartItems.length === 0) {
      throw new Error("Cart is empty. Cannot place an order.");
    }

    const client = await db.pool.connect();

    try {
      await client.query("BEGIN");

      const totalAmount = cartItems.reduce((sum, item) => {
        return sum + Number(item.unitPrice) * Number(item.quantity);
      }, 0);

      const orderInsertQuery = `
        INSERT INTO orders (user_id, total_amount, delivery_address, status)
        VALUES ($1, $2, $3, 'pending')
        RETURNING id, user_id, total_amount, delivery_address, status, created_at
      `;
      const orderResult = await client.query(orderInsertQuery, [
        userId,
        Number(totalAmount.toFixed(2)),
        deliveryAddress.trim(),
      ]);
      const createdOrder = orderResult.rows[0];

      const itemInsertQuery = `
        INSERT INTO order_items (order_id, food_item_id, quantity, unit_price)
        VALUES ($1, $2, $3, $4)
        RETURNING id, order_id, food_item_id, quantity, unit_price
      `;

      const insertedItems = [];
      for (const item of cartItems) {
        const itemRes = await client.query(itemInsertQuery, [
          createdOrder.id,
          item.foodItemId,
          Number(item.quantity),
          Number(item.unitPrice),
        ]);
        insertedItems.push(itemRes.rows[0]);
      }

      await client.query("COMMIT");

      return {
        ...createdOrder,
        items: insertedItems,
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  },

  async findByUserId(userId) {
    const query = `
      SELECT
        o.id,
        o.user_id,
        o.total_amount,
        o.delivery_address,
        o.status,
        o.created_at,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'food_item_id', oi.food_item_id,
              'name', COALESCE(fi.name, 'Removed Item'),
              'image_url', COALESCE(fi.image_url, '/images/placeholder.png'),
              'quantity', oi.quantity,
              'unit_price', oi.unit_price
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'
        ) AS items
      FROM orders o
      LEFT JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN food_items fi ON fi.id = oi.food_item_id
      WHERE o.user_id = $1
      GROUP BY o.id
      ORDER BY o.created_at DESC
    `;
    const { rows } = await db.query(query, [userId]);
    return rows;
  },

  async getAllForAdmin() {
    const query = `
      SELECT
        o.id,
        o.user_id,
        u.full_name AS customer_name,
        u.email AS customer_email,
        o.total_amount,
        o.delivery_address,
        o.status,
        o.created_at,
        COALESCE(
          json_agg(
            json_build_object(
              'id', oi.id,
              'food_item_id', oi.food_item_id,
              'name', COALESCE(fi.name, 'Removed Item'),
              'quantity', oi.quantity,
              'unit_price', oi.unit_price
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'
        ) AS items
      FROM orders o
      JOIN users u ON u.id = o.user_id
      LEFT JOIN order_items oi ON oi.order_id = o.id
      LEFT JOIN food_items fi ON fi.id = oi.food_item_id
      GROUP BY o.id, u.full_name, u.email
      ORDER BY o.created_at DESC
    `;
    const { rows } = await db.query(query);
    return rows;
  },

  async updateStatus(orderId, status) {
    const validStatuses = ["pending", "preparing", "out_for_delivery", "delivered", "cancelled"];
    if (!validStatuses.includes(status)) {
      throw new Error("Invalid order status.");
    }

    const query = `
      UPDATE orders
      SET status = $1
      WHERE id = $2
      RETURNING id, user_id, total_amount, delivery_address, status, created_at
    `;
    const { rows } = await db.query(query, [status, orderId]);
    return rows[0] || null;
  },
};

module.exports = Order;