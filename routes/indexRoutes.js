const express = require("express");
const router = express.Router();
const menuController = require("../controllers/menuController");

// GET / - Public food menu gallery with Cloudinary pictures & prices
router.get("/", menuController.index);

// GET /menu/:id - Single dish details
router.get("/menu/:id", menuController.showItem);

module.exports = router;