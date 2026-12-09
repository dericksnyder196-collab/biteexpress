const FoodItem = require("../models/FoodItem");
const Order = require("../models/Order");
const { uploadToCloudinary, deleteFromCloudinary } = require("../config/cloudinary");

const ALLOWED_STATUSES = ["pending", "preparing", "out_for_delivery", "delivered", "cancelled"];
const ALLOWED_CATEGORIES = ["Seasoning", "Provisions", "Vegetables", "Drinks"];
const MAX_RWF_PRICE = 100000000; // 100,000,000 RWF

function validateFoodInput({ name, price, category }) {
  const cleanName = typeof name === "string" ? name.trim() : "";
  const numericPrice = Number(price);
  const rawCategory = typeof category === "string" ? category.trim() : "";
  const cleanCategory = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : "Provisions";

  if (!cleanName || cleanName.length > 120) {
    return { error: "Item name is required and must be under 120 characters." };
  }

  if (!Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > MAX_RWF_PRICE) {
    return { error: "Please enter a valid non-negative price in RWF." };
  }

  return {
    cleanName,
    numericPrice: Math.round(numericPrice),
    cleanCategory,
  };
}

function getCategoryRedirectQuery(category, statusNotice = null) {
  const params = new URLSearchParams();
  if (ALLOWED_CATEGORIES.includes(category)) {
    params.set("category", category);
  }
  if (statusNotice) {
    params.set("notice", statusNotice);
  }
  const queryString = params.toString();
  return queryString ? `?${queryString}` : "";
}

const adminController = {
  async dashboard(req, res, next) {
    try {
      const requestedCategory = typeof req.query.category === "string" ? req.query.category.trim() : "";
      const activeCategory = ALLOWED_CATEGORIES.includes(requestedCategory) ? requestedCategory : null;
      const requestedView = typeof req.query.view === "string" ? req.query.view.trim().toLowerCase() : "";
      const activeAdminView = !activeCategory && requestedView === "orders" ? "orders" : "items";
      const notice = typeof req.query.notice === "string" ? req.query.notice : null;

      const [allItems, orders] = await Promise.all([
        FoodItem.getAll(),
        Order.getAllForAdmin(),
      ]);

      const items = activeCategory
        ? allItems.filter((item) => item.category === activeCategory)
        : allItems;

      const pageTitle = activeCategory
        ? `${activeCategory} Admin | BiteExpress`
        : activeAdminView === "orders"
          ? "Customer Orders | BiteExpress"
          : "Admin Dashboard | BiteExpress";

      res.render("admin/dashboard", {
        title: pageTitle,
        hideTopNav: true,
        activeAdminTab: activeCategory ? "category" : "dashboard",
        activeAdminView,
        activeCategory,
        categories: ALLOWED_CATEGORIES,
        items,
        orders,
        allowedStatuses: ALLOWED_STATUSES,
        notice,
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
      activeAdminView: "items",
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
          activeAdminView: "items",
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
          activeAdminView: "items",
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

      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(validation.cleanCategory, "item_added")}`);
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
      const rawPrice = typeof req.body.price === "string" ? req.body.price.replace(/,/g, "").trim() : req.body.price;
      const numericPrice = Number(rawPrice);

      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).redirect("/admin/dashboard?notice=invalid_price");
      }

      const existing = await FoodItem.getById(itemId);
      if (!existing) {
        return res.status(404).redirect("/admin/dashboard?notice=not_found");
      }

      if (rawPrice === "" || !Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > MAX_RWF_PRICE) {
        return res
          .status(400)
          .redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category, "invalid_price")}`);
      }

      const updated = await FoodItem.update(itemId, { price: Math.round(numericPrice) });
      if (!updated) {
        return res
          .status(404)
          .redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category, "not_found")}`);
      }

      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category, "price_updated")}`);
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

      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category, "photo_updated")}`);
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
      return res.redirect(`/admin/dashboard${getCategoryRedirectQuery(existing.category, "status_updated")}`);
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

      const redirectQuery = deleted ? getCategoryRedirectQuery(deleted.category, "item_deleted") : "";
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
        return res.status(400).redirect("/admin/dashboard?view=orders");
      }

      await Order.updateStatus(orderId, status);
      return res.redirect("/admin/dashboard?view=orders&notice=order_updated");
    } catch (err) {
      next(err);
    }
  },
};

module.exports = adminController;