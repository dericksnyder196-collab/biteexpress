const FoodItem = require("../models/FoodItem");
const Order = require("../models/Order");
const { uploadToCloudinary, deleteFromCloudinary } = require("../config/cloudinary");

const ALLOWED_STATUSES = ["pending", "preparing", "out_for_delivery", "delivered", "cancelled"];
const ALLOWED_CATEGORIES = ["Seasoning", "Provisions", "Vegetables", "Drinks"];

function validateFoodInput({ name, price, category }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const numericPrice = Number(price);
  const rawCategory = typeof category === "string" ? category.trim() : "";
  const cleanCategory = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : "Provisions";

  if (!cleanName || cleanName.length > 120) {
    return { error: "Item name is required and must be under 120 characters." };
  }

  if (!Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > 999999.99) {
    return { error: "Please enter a valid non-negative price." };
  }

  return {
    cleanName,
    numericPrice: Number(numericPrice.toFixed(2)),
    cleanCategory,
  };
}

function getCategoryRedirectQuery(category) {
  return ALLOWED_CATEGORIES.includes(category)
    ? `?category=${encodeURIComponent(category)}`
    : "";
}

const adminController = {
  async dashboard(req, res, next) {
    try {
      const requestedCategory = typeof req.query.category === "string" ? req.query.category.trim() : "";
      const activeCategory = ALLOWED_CATEGORIES.includes(requestedCategory) ? requestedCategory : null;

      const [allItems, orders] = await Promise.all([
        FoodItem.getAll(),
        Order.getAllForAdmin(),
      ]);

      const items = activeCategory
        ? allItems.filter((item) => item.category === activeCategory)
        : allItems;

      res.render("admin/dashboard", {
        title: activeCategory ? `${activeCategory} Admin | BiteExpress` : "Admin Dashboard | BiteExpress",
        hideTopNav: true,
        activeAdminTab: activeCategory ? "category" : "dashboard",
        activeCategory,
        categories: ALLOWED_CATEGORIES,
        items,
        orders,
        allowedStatuses: ALLOWED_STATUSES,
      });
    } catch (err) {
      next(err);
    }
  },

  renderAddItem(req, res) {
    const requestedCategory = typeof req.query.category === "string" ? req.query.category.trim() : "";
    const defaultCategory = ALLOWED_CATEGORIES.includes(requestedCategory) ? requestedCategory : "Seasoning";

    res.render("admin/addItem", {
      title: "Add New Item | BiteExpress",
      hideTopNav: true,
      activeAdminTab: "add",
      activeCategory: null,
      error: null,
      categories: ALLOWED_CATEGORIES,
      formData: {
        name: "",
        description: "",
        price: "",
        category: defaultCategory,
        isAvailable: true,
      },
    });
  },

  async createItem(req, res, next) {
    let uploadedResult = null;

    try {
      const { name, description, price, category, is_available } = req.body;
      const validation = validateFoodInput({ name, price, category });

      if (validation.error) {
        return res.status(400).render("admin/addItem", {
          title: "Add New Item | BiteExpress",
          hideTopNav: true,
          activeAdminTab: "add",
          activeCategory: null,
          error: validation.error,
          categories: ALLOWED_CATEGORIES,
          formData: {
            name: name || "",
            description: description || "",
            price: price || "",
            category: ALLOWED_CATEGORIES.includes(category) ? category : "Seasoning",
            isAvailable: is_available === "true" || is_available === "on",
          },
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).render("admin/addItem", {
          title: "Add New Item | BiteExpress",
          hideTopNav: true,
          activeAdminTab: "add",
          activeCategory: null,
          error: "Please upload an item photo.",
          categories: ALLOWED_CATEGORIES,
          formData: {
            name,
            description: description || "",
            price,
            category: validation.cleanCategory,
            isAvailable: is_available === "true" || is_available === "on",
          },
        });
      }

      uploadedResult = await uploadToCloudinary(req.file.buffer);

      await FoodItem.create({
        name: validation.cleanName,
        description: typeof description === "string" ? description.trim().slice(0, 1000) : "",
        price: validation.numericPrice,
        category: validation.cleanCategory,
        imageUrl: uploadedResult.secure_url,
        imagePublicId: uploadedResult.public_id,
        isAvailable: is_available === "true" || is_available === "on",
      });

      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(validation.cleanCategory)}`);
    } catch (err) {
      if (uploadedResult && uploadedResult.public_id) {
        await deleteFromCloudinary(uploadedResult.public_id).catch(() => {});
      }
      next(err);
    }
  },

  async updatePrice(req, res, next) {
    try {
      const itemId = Number.parseInt(req.params.id, 10);
      const numericPrice = Number(req.body.price);

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).redirect("/admin/dashboard");
      }

      if (!Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > 999999.99) {
        return res.status(400).redirect("/admin/dashboard");
      }

      const existing = await FoodItem.getById(itemId);
      if (!existing) {
        return res.status(404).redirect("/admin/dashboard");
      }

      await FoodItem.update(itemId, { price: Number(numericPrice.toFixed(2)) });
      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category)}`);
    } catch (err) {
      next(err);
    }
  },

  async updateImage(req, res, next) {
    let uploadedResult = null;

    try {
      const itemId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).redirect("/admin/dashboard");
      }

      const existing = await FoodItem.getById(itemId);
      if (!existing) {
        return res.status(404).redirect("/admin/dashboard");
      }

      if (!req.file || !req.file.buffer) {
        return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category)}`);
      }

      uploadedResult = await uploadToCloudinary(req.file.buffer);

      await FoodItem.update(itemId, {
        imageUrl: uploadedResult.secure_url,
        imagePublicId: uploadedResult.public_id,
      });

      if (existing.image_public_id) {
        await deleteFromCloudinary(existing.image_public_id).catch((err) => {
          console.error("Failed to remove old Cloudinary image:", err);
        });
      }

      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category)}`);
    } catch (err) {
      if (uploadedResult && uploadedResult.public_id) {
        await deleteFromCloudinary(uploadedResult.public_id).catch(() => {});
      }
      next(err);
    }
  },

  async toggleAvailability(req, res, next) {
    try {
      const itemId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).redirect("/admin/dashboard");
      }

      const existing = await FoodItem.getById(itemId);
      if (!existing) {
        return res.status(404).redirect("/admin/dashboard");
      }

      await FoodItem.update(itemId, { isAvailable: !existing.is_available });
      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category)}`);
    } catch (err) {
      next(err);
    }
  },

  async deleteItem(req, res, next) {
    try {
      const itemId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).redirect("/admin/dashboard");
      }

      const deleted = await FoodItem.delete(itemId);
      if (deleted && deleted.image_public_id) {
        await deleteFromCloudinary(deleted.image_public_id).catch((err) => {
          console.error("Failed to remove Cloudinary image:", err);
        });
      }

      const redirectQuery = deleted ? getCategoryRedirectQuery(deleted.category) : "";
      return res.redirect(`/admin/dashboard${redirectQuery}`);
    } catch (err) {
      next(err);
    }
  },

  async updateOrderStatus(req, res, next) {
    try {
      const orderId = Number.parseInt(req.params.id, 10);
      const { status } = req.body;

      if (!Number.isInteger(orderId) || orderId <= 0 || !ALLOWED_STATUSES.includes(status)) {
        return res.status(400).redirect("/admin/dashboard");
      }

      await Order.updateStatus(orderId, status);
      return res.redirect("/admin/dashboard");
    } catch (err) {
      next(err);
    }
  },
};

module.exports = adminController;