const multer = require("multer");

function notFoundHandler(req, res, next) {
  res.status(404).render("error", {
    title: "Page Not Found | BiteExpress",
    message: "The page or dish you are looking for could not be found.",
    statusCode: 404,
  });
}

function errorHandler(err, req, res, next) {
  console.error("BiteExpress Error:", err);

  let statusCode = err.statusCode || 500;
  let message = err.message || "Something went wrong on our end.";

  if (err instanceof multer.MulterError) {
    statusCode = 400;
    if (err.code === "LIMIT_FILE_SIZE") {
      message = "Image file is too large. Maximum allowed size is 5 MB.";
    } else {
      message = `Upload error: ${err.message}`;
    }
  } else if (
    err.message &&
    (err.message.includes("Invalid file type") || err.message.includes("Only image files"))
  ) {
    statusCode = 400;
  }

  if (res.headersSent) {
    return next(err);
  }

  res.status(statusCode).render("error", {
    title: `Error ${statusCode} | BiteExpress`,
    message,
    statusCode,
  });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};