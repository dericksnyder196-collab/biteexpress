const Order = require("../models/Order");
const { buildHydratedCart } = require("./cartController");

const orderController = {
  async history(req, res, next) {
    try {
      const userId = req.session.user.id;
      const orders = await Order.findByUserId(userId);

      res.render("orders/history", {
        title: "My Orders | BiteExpress",
        orders,
        orderPlaced: req.query.placed === "1",
      });
    } catch (err) {
      next(err);
    }
  },

  async checkout(req, res, next) {
    try {
      const userId = req.session.user.id;
      const deliveryAddress =
        typeof req.body.deliveryAddress === "string" ? req.body.deliveryAddress.trim() : "";

      if (!deliveryAddress || deliveryAddress.length < 5 || deliveryAddress.length > 300) {
        const rawCart = Array.isArray(req.session.cart) ? req.session.cart : [];
        const { items, subtotal } = await buildHydratedCart(rawCart);

        return res.status(400).render("orders/cart", {
          title: "Your Cart | BiteExpress",
          cartItems: items,
          subtotal,
          error: "Please enter a valid delivery address (at least 5 characters).",
        });
      }

      const rawCart = Array.isArray(req.session.cart) ? req.session.cart : [];
      const { items } = await buildHydratedCart(rawCart);

      if (items.length === 0) {
        return res.status(400).render("orders/cart", {
          title: "Your Cart | BiteExpress",
          cartItems: [],
          subtotal: 0,
          error: "Your cart is empty or contains unavailable items.",
        });
      }

      const orderPayload = items.map((item) => ({
        foodItemId: item.foodItemId,
        quantity: item.quantity,
        unitPrice: item.price,
      }));

      await Order.createWithItems({
        userId,
        deliveryAddress,
        cartItems: orderPayload,
      });

      // Clear cart only after transaction commits
      req.session.cart = [];

      return res.redirect("/orders?placed=1");
    } catch (err) {
      next(err);
    }
  },
};

module.exports = orderController;