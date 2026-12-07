const FoodItem = require("../models/FoodItem");

function parsePositiveInt(value, fallback = 1) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 50) {
    return fallback;
  }
  return parsed;
}

async function buildHydratedCart(rawCart = []) {
  const hydratedItems = [];
  let subtotal = 0;

  for (const entry of rawCart) {
    const itemId = Number.parseInt(entry.foodItemId, 10);
    const quantity = parsePositiveInt(entry.quantity, 0);
    if (!Number.isInteger(itemId) || itemId <= 0 || quantity <= 0) continue;

    const dbItem = await FoodItem.getById(itemId);
    if (!dbItem || !dbItem.is_available) continue;

    const unitPrice = Number(dbItem.price);
    const lineTotal = Number((unitPrice * quantity).toFixed(2));
    subtotal = Number((subtotal + lineTotal).toFixed(2));

    hydratedItems.push({
      foodItemId: dbItem.id,
      name: dbItem.name,
      price: unitPrice,
      imageUrl: dbItem.image_url || "/images/placeholder.png",
      quantity,
      lineTotal,
    });
  }

  return { items: hydratedItems, subtotal };
}

const cartController = {
  async viewCart(req, res, next) {
    try {
      const rawCart = Array.isArray(req.session.cart) ? req.session.cart : [];
      const { items, subtotal } = await buildHydratedCart(rawCart);

      // Keep session cart synced with valid items only
      req.session.cart = items.map((i) => ({
        foodItemId: i.foodItemId,
        quantity: i.quantity,
      }));

      res.render("orders/cart", {
        title: "Your Cart | BiteExpress",
        cartItems: items,
        subtotal,
      });
    } catch (err) {
      next(err);
    }
  },

  async addItem(req, res, next) {
    try {
      const foodItemId = Number.parseInt(req.body.foodItemId, 10);
      const quantity = parsePositiveInt(req.body.quantity, 1);

      if (!Number.isInteger(foodItemId) || foodItemId <= 0) {
        return res.status(400).redirect("/");
      }

      const dbItem = await FoodItem.getById(foodItemId);
      if (!dbItem || !dbItem.is_available) {
        return res.status(404).render("error", {
          title: "Unavailable Item | BiteExpress",
          message: "Sorry, that dish is currently unavailable.",
          statusCode: 404,
        });
      }

      if (!Array.isArray(req.session.cart)) {
        req.session.cart = [];
      }

      const existingIndex = req.session.cart.findIndex((i) => i.foodItemId === foodItemId);
      if (existingIndex > -1) {
        const nextQty = Math.min(50, req.session.cart[existingIndex].quantity + quantity);
        req.session.cart[existingIndex].quantity = nextQty;
      } else {
        req.session.cart.push({ foodItemId, quantity });
      }

      return res.redirect("/cart");
    } catch (err) {
      next(err);
    }
  },

  async updateItem(req, res, next) {
    try {
      const foodItemId = Number.parseInt(req.body.foodItemId, 10);
      const quantity = Number.parseInt(req.body.quantity, 10);

      if (!Array.isArray(req.session.cart) || !Number.isInteger(foodItemId)) {
        return res.redirect("/cart");
      }

      if (!Number.isInteger(quantity) || quantity <= 0) {
        req.session.cart = req.session.cart.filter((i) => i.foodItemId !== foodItemId);
      } else {
        const clampedQty = Math.min(50, quantity);
        req.session.cart = req.session.cart.map((i) =>
          i.foodItemId === foodItemId ? { ...i, quantity: clampedQty } : i
        );
      }

      return res.redirect("/cart");
    } catch (err) {
      next(err);
    }
  },

  removeItem(req, res) {
    const foodItemId = Number.parseInt(req.body.foodItemId, 10);
    if (Array.isArray(req.session.cart) && Number.isInteger(foodItemId)) {
      req.session.cart = req.session.cart.filter((i) => i.foodItemId !== foodItemId);
    }
    return res.redirect("/cart");
  },
};

module.exports = {
  ...cartController,
  buildHydratedCart,
};