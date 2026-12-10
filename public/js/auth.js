document.addEventListener("DOMContentLoaded", () => {
  // 1. Show / Hide Password Toggles
  document.querySelectorAll(".js-toggle-password").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-target");
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;

      const showing = input.type === "text";
      input.type = showing ? "password" : "text";
      const nextLabel = showing
        ? btn.getAttribute("data-show-text") || "Show"
        : btn.getAttribute("data-hide-text") || "Hide";
      btn.textContent = nextLabel;
      btn.setAttribute("aria-label", nextLabel);
      btn.setAttribute("aria-pressed", String(!showing));
    });
  });

  // 2. Adaptive Mobile Keyboard for Email vs Rwanda Phone
  const identifierInput = document.getElementById("identifier");
  if (identifierInput) {
    identifierInput.addEventListener("input", () => {
      const val = identifierInput.value.trim();
      if (/^(\+?250|07|\d{2,})/.test(val) && !val.includes("@")) {
        identifierInput.setAttribute("inputmode", "tel");
      } else {
        identifierInput.setAttribute("inputmode", "email");
      }
    });
  }

  // 3. Password Strength Meter (Length & Variety)
  const passwordInput = document.getElementById("password");
  const strengthBar = document.getElementById("passwordStrengthBar");
  const strengthText = document.getElementById("passwordStrengthText");

  function evaluatePasswordStrength(pwd) {
    if (!pwd) return { score: 0, label: "Use 10+ characters (a passphrase works best)", cls: "" };
    let score = 0;
    if (pwd.length >= 10) score += 2;
    else if (pwd.length >= 8) score += 1;
    if (pwd.length >= 14) score += 1;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
    if (/\d/.test(pwd)) score += 1;
    if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

    if (pwd.length < 10) {
      return { score: 25, label: "Too short — add at least 10 characters", cls: "is-weak" };
    }
    if (score <= 3) {
      return { score: 50, label: "Fair — add more words or symbols", cls: "is-fair" };
    }
    if (score <= 4) {
      return { score: 75, label: "Good password", cls: "is-good" };
    }
    return { score: 100, label: "Strong password", cls: "is-strong" };
  }

  if (passwordInput && strengthBar && strengthText) {
    passwordInput.addEventListener("input", () => {
      const result = evaluatePasswordStrength(passwordInput.value);
      strengthBar.style.width = `${result.score}%`;
      strengthBar.className = `strength-meter-bar ${result.cls}`.trim();
      strengthText.textContent = result.label;
    });
  }

  // 4. Inline Validation + Button Loading State
  function isValidIdentifier(val) {
    const trimmed = val.trim();
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    const cleanedPhone = trimmed.replace(/[\s\-().]/g, "");
    const phoneOk = /^(\+?250|0)?(78|79|72|73)\d{7}$/.test(cleanedPhone);
    return emailOk || phoneOk;
  }

  function setFieldError(input, message) {
    const errorEl = document.getElementById(`${input.id}Error`);
    if (errorEl) errorEl.textContent = message;
    input.classList.toggle("input-invalid", Boolean(message));
  }

  function validateField(input) {
    const rule = input.getAttribute("data-validate");
    if (!rule) return true;

    if (rule === "fullName") {
      const len = input.value.trim().length;
      const ok = len >= 2 && len <= 100;
      setFieldError(input, ok ? "" : "Enter your full name (2–100 characters).");
      return ok;
    }

    if (rule === "identifier") {
      const ok = isValidIdentifier(input.value);
      setFieldError(
        input,
        ok ? "" : "Enter a valid email or Rwanda number (078/079/072/073...)."
      );
      return ok;
    }

    if (rule === "required") {
      const ok = input.value.length > 0;
      setFieldError(input, ok ? "" : "This field is required.");
      return ok;
    }

    if (rule === "newPassword") {
      const len = input.value.length;
      const ok = len >= 10 && len <= 72;
      setFieldError(input, ok ? "" : "Password must be 10–72 characters long.");
      return ok;
    }

    if (rule === "confirmPassword") {
      const mainPwd = document.getElementById("password");
      const ok = Boolean(mainPwd) && input.value === mainPwd.value && input.value.length > 0;
      setFieldError(input, ok ? "" : "Passwords do not match.");
      return ok;
    }

    if (rule === "checkbox") {
      const ok = input.checked;
      setFieldError(input, ok ? "" : "Please accept the Terms and Privacy Policy.");
      return ok;
    }

    return true;
  }

  document.querySelectorAll(".js-auth-form").forEach((form) => {
    const validatedInputs = Array.from(form.querySelectorAll("[data-validate]"));

    validatedInputs.forEach((input) => {
      const eventName = input.type === "checkbox" ? "change" : "blur";
      input.addEventListener(eventName, () => validateField(input));
    });

    form.addEventListener("submit", (e) => {
      let allValid = true;
      for (const input of validatedInputs) {
        if (!validateField(input)) {
          allValid = false;
        }
      }

      if (!allValid) {
        e.preventDefault();
        const firstInvalid = form.querySelector(".input-invalid");
        if (firstInvalid) firstInvalid.focus();
        return;
      }

      const submitBtn = form.querySelector(".js-submit-btn");
      if (submitBtn) {
        submitBtn.disabled = true;
        const loadingText = submitBtn.getAttribute("data-loading-text");
        if (loadingText) submitBtn.textContent = loadingText;
      }
    });
  });
});