const express = require("express");
const router = express.Router();
const adminController = require("../controllers/adminController");
const { isAdmin } = require("../middlewares/authMiddleware");
const upload = require("../middlewares/uploadMiddleware");

// Require admin role for all /admin routes
router.use(isAdmin);

// GET /admin/dashboard (supports ?category=Seasoning|Provisions|Vegetables|Drinks)
router.get("/dashboard", adminController.dashboard);

// GET & POST /admin/items/new
router.get("/items/new", adminController.renderAddItem);
router.post("/items/new", upload.single("image"), adminController.createItem);

// POST /admin/items/:id/price - Update dish price
router.post("/items/:id/price", adminController.updatePrice);

// POST /admin/items/:id/image - Replace dish photo on Cloudinary
router.post("/items/:id/image", upload.single("image"), adminController.updateImage);

// POST /admin/items/:id/toggle - Toggle availability
router.post("/items/:id/toggle", adminController.toggleAvailability);

// POST /admin/items/:id/delete - Delete item & remove Cloudinary asset
router.post("/items/:id/delete", adminController.deleteItem);

// POST /admin/orders/:id/status - Update order status
router.post("/orders/:id/status", adminController.updateOrderStatus);

module.exports = router;