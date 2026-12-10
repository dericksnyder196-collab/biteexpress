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

  // Bottom dock search popover toggle + focus
  const dockSearchToggle = document.getElementById("dockSearchToggle");
  const dockSearchPopover = document.getElementById("dockSearchPopover");
  const dockSearchInput = document.getElementById("dockSearchInput");
  const dockSearchClose = document.getElementById("dockSearchClose");

  if (dockSearchToggle && dockSearchPopover && dockSearchInput) {
    const isSearchOpen = () => dockSearchPopover.classList.contains("is-open");

    const setSearchOpen = (open) => {
      dockSearchPopover.classList.toggle("is-open", open);
      dockSearchPopover.setAttribute("aria-hidden", String(!open));
      dockSearchToggle.setAttribute("aria-expanded", String(open));
      if (open) {
        setTimeout(() => dockSearchInput.focus(), 0);
      }
    };

    dockSearchToggle.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      setSearchOpen(!isSearchOpen());
    });

    if (dockSearchClose) {
      dockSearchClose.addEventListener("click", (e) => {
        e.preventDefault();
        setSearchOpen(false);
      });
    }

    document.addEventListener("click", (e) => {
      if (!isSearchOpen()) return;
      if (!dockSearchPopover.contains(e.target) && !dockSearchToggle.contains(e.target)) {
        setSearchOpen(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isSearchOpen()) {
        setSearchOpen(false);
      }
    });
  }

  // Admin mobile Gemini-style dropdown toggle
  const sidebar = document.getElementById("adminSidebar");
  const toggleBtn = document.getElementById("geminiMobileTrigger");
  const drawer = document.getElementById("geminiNavDrawer");
  const arrow = document.getElementById("geminiPillArrow");

  if (!sidebar || !toggleBtn || !drawer) return;

  const setOpen = (open) => {
    sidebar.classList.toggle("is-mobile-open", open);
    drawer.classList.toggle("is-open", open);
    toggleBtn.setAttribute("aria-expanded", String(open));
    if (arrow) {
      arrow.style.transform = open ? "rotate(180deg)" : "";
    }
  };

  toggleBtn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    const isOpen = drawer.classList.contains("is-open");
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

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setOpen(false);
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 860) {
      setOpen(false);
    }
  });
});