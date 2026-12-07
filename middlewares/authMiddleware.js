function isAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  req.session.returnTo = req.originalUrl;
  return res.redirect("/auth/login");
}

function isAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === "admin") {
    return next();
  }
  if (!req.session || !req.session.user) {
    return res.redirect("/auth/login");
  }
  return res.status(403).render("error", {
    title: "Access Denied | BiteExpress",
    message: "You do not have administrator permission to access this page.",
    statusCode: 403,
  });
}

module.exports = {
  isAuthenticated,
  isAdmin,
};function isAuthenticated(req, res, next) {
  if (req.session && req.session.user) {
    return next();
  }
  req.session.returnTo = req.originalUrl;
  return res.redirect("/auth/login");
}

function isAdmin(req, res, next) {
  if (req.session && req.session.user && req.session.user.role === "admin") {
    return next();
  }
  if (!req.session || !req.session.user) {
    return res.redirect("/auth/login");
  }
  return res.status(403).render("error", {
    title: "Access Denied | BiteExpress",
    message: "You do not have administrator permission to access this page.",
    statusCode: 403,
  });
}

module.exports = {
  isAuthenticated,
  isAdmin,
};