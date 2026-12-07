const express = require("express");
const router = express.Router();
const orderController = require("../controllers/orderController");
const { isAuthenticated } = require("../middlewares/authMiddleware");

// GET /orders - Customer order history
router.get("/", isAuthenticated, orderController.history);

// POST /orders/checkout - Submit order to Neon PostgreSQL
router.post("/checkout", isAuthenticated, orderController.checkout);

module.exports = router;