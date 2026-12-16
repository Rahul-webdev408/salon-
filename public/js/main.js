const menuToggle = document.getElementById("menuToggle");
const mainNav = document.getElementById("mainNav");
const setMenuOpen = open => {
  mainNav?.classList.toggle("open", open);
  menuToggle?.setAttribute("aria-expanded", String(open));
  menuToggle?.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
};
menuToggle?.addEventListener("click", () => setMenuOpen(!mainNav.classList.contains("open")));
mainNav?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => setMenuOpen(false)));
document.addEventListener("keydown", event => {
  if (event.key === "Escape") setMenuOpen(false);
});

document.getElementById("year").textContent = new Date().getFullYear();
const dateInput = document.getElementById("preferredDate");
if (dateInput) dateInput.min = new Date().toISOString().split("T")[0];

document.querySelectorAll("[data-service]").forEach(link => {
  link.addEventListener("click", () => {
    const serviceSelect = document.querySelector('#appointmentForm select[name="service"]');
    if (serviceSelect) serviceSelect.value = link.dataset.service;
  });
});

async function submitSalonForm(form, feedback, type) {
  const button = form.querySelector('button[type="submit"]');
  const data = Object.fromEntries(new FormData(form).entries());
  data.type = type;
  feedback.textContent = "Sending your request...";
  button.disabled = true;
  try {
    const response = await fetch("/api/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Something went wrong.");
    feedback.textContent = "✓ " + result.message;
    form.reset();
  } catch (error) {
    feedback.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

document.getElementById("appointmentForm")?.addEventListener("submit", event => {
  event.preventDefault();
  submitSalonForm(event.currentTarget, document.getElementById("appointmentFeedback"), "appointment");
});
