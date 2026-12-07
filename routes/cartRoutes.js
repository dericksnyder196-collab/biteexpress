const express = require("express");
const router = express.Router();
const cartController = require("../controllers/cartController");

// GET /cart - View cart
router.get("/", cartController.viewCart);

// POST /cart/add - Add food item to session cart
router.post("/add", cartController.addItem);

// POST /cart/update - Update item quantity
router.post("/update", cartController.updateItem);

// POST /cart/remove - Remove item from cart
router.post("/remove", cartController.removeItem);

module.exports = router;