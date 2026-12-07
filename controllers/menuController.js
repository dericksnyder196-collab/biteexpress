const FoodItem = require("../models/FoodItem");

const STORE_CATEGORIES = ["Seasoning", "Provisions", "Vegetables", "Drinks"];

const menuController = {
  async index(req, res, next) {
    try {
      const rawCategory =
        typeof req.query.category === "string" && req.query.category.trim()
          ? req.query.category.trim()
          : "All";

      const matchedCategory = STORE_CATEGORIES.find(
        (cat) => cat.toLowerCase() === rawCategory.toLowerCase()
      );
      const selectedCategory =
        rawCategory.toLowerCase() === "all"
          ? "All"
          : matchedCategory || rawCategory;

      const searchTerm =
        typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

      const [dbCategories, availableItems] = await Promise.all([
        FoodItem.getCategories(),
        FoodItem.getAll({
          category: null,
          onlyAvailable: true,
        }),
      ]);

      const categoryFilteredItems =
        selectedCategory === "All"
          ? availableItems
          : availableItems.filter(
              (item) =>
                typeof item.category === "string" &&
                item.category.trim().toLowerCase() === selectedCategory.toLowerCase()
            );

      const items = searchTerm
        ? categoryFilteredItems.filter(
            (item) =>
              item.name.toLowerCase().includes(searchTerm) ||
              (item.description && item.description.toLowerCase().includes(searchTerm))
          )
        : categoryFilteredItems;

      const mergedCategories = Array.from(
        new Set([
          ...STORE_CATEGORIES,
          ...(Array.isArray(dbCategories) ? dbCategories.filter(Boolean) : []),
        ])
      );

      res.render("menu/index", {
        title:
          selectedCategory === "All"
            ? "Menu | BiteExpress"
            : `${selectedCategory} | BiteExpress`,
        items,
        categories: ["All", ...mergedCategories],
        selectedCategory,
        searchQuery: req.query.q || "",
      });
    } catch (err) {
      next(err);
    }
  },

  async showItem(req, res, next) {
    try {
      const itemId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).render("error", {
          title: "Invalid Item | BiteExpress",
          message: "Invalid food item identifier.",
          statusCode: 400,
        });
      }

      const item = await FoodItem.getById(itemId);
      if (!item) {
        return res.status(404).render("error", {
          title: "Item Not Found | BiteExpress",
          message: "This item is no longer available on the BiteExpress menu.",
          statusCode: 404,
        });
      }

      res.render("menu/itemDetails", {
        title: `${item.name} | BiteExpress`,
        item,
      });
    } catch (err) {
      next(err);
    }
  },
};

module.exports = menuController;