document.addEventListener("DOMContentLoaded", () => {
  // Live image preview when admin selects a dish picture before uploading to Cloudinary
  const imageInput = document.getElementById("image");
  const previewContainer = document.getElementById("imagePreviewContainer");
  const previewImg = document.getElementById("imagePreview");

  if (imageInput && previewContainer && previewImg) {
    imageInput.addEventListener("change", (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) {
        previewContainer.classList.add("hidden");
        previewImg.src = "";
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      previewImg.src = objectUrl;
      previewContainer.classList.remove("hidden");
    });
  }

  // Confirm before deleting a menu item
  const deleteForms = document.querySelectorAll(".js-confirm-delete");
  deleteForms.forEach((form) => {
    form.addEventListener("submit", (event) => {
      const confirmed = window.confirm(
        "Delete this dish from BiteExpress? Its image will also be removed from Cloudinary."
      );
      if (!confirmed) {
        event.preventDefault();
      }
    });
  });
});
document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("adminSidebar");
  const toggleBtn = document.getElementById("adminMenuToggle");
  const drawer = document.getElementById("adminNavDrawer");

  if (!sidebar || !toggleBtn || !drawer) return;

  const setOpen = (open) => {
    sidebar.classList.toggle("is-open", open);
    toggleBtn.setAttribute("aria-expanded", String(open));
  };

  toggleBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = sidebar.classList.contains("is-open");
    setOpen(!isOpen);
  });

  document.addEventListener("click", (e) => {
    if (!sidebar.contains(e.target)) {
      setOpen(false);
    }
  });

  drawer.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });
});