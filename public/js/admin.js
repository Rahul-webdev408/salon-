const loginPanel = document.getElementById("loginPanel");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("loginForm");
const loginFeedback = document.getElementById("loginFeedback");
const rows = document.getElementById("enquiryRows");
let allEnquiries = [];
let allFeedbacks = [];

function showDashboard(name) {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  document.getElementById("welcomeText").textContent = `Welcome, ${name}. Manage your latest enquiries and feedback here.`;
  loadEnquiries();
  loadFeedbacks();
}
function showLogin() {
  dashboard.hidden = true;
  loginPanel.hidden = false;
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed.");
  return data;
}
async function checkSession() {
  try {
    const data = await api("/api/admin/me");
    showDashboard(data.name);
  } catch { showLogin(); }
}
loginForm.addEventListener("submit", async event => {
  event.preventDefault();
  const button = loginForm.querySelector("button");
  button.disabled = true;
  loginFeedback.textContent = "Signing in...";
  const values = Object.fromEntries(new FormData(loginForm).entries());
  try {
    const data = await api("/api/admin/login", { method: "POST", body: JSON.stringify(values) });
    loginFeedback.textContent = "";
    loginForm.reset();
    showDashboard(data.name);
  } catch (error) {
    loginFeedback.textContent = error.message;
  } finally { button.disabled = false; }
});
document.getElementById("logoutButton").addEventListener("click", async () => {
  try { await api("/api/admin/logout", { method: "POST" }); } catch {}
  showLogin();
});
document.getElementById("refreshButton").addEventListener("click", loadEnquiries);
document.getElementById("searchInput").addEventListener("input", renderEnquiries);
document.getElementById("statusFilter").addEventListener("change", renderEnquiries);
document.getElementById("feedbackRefreshButton").addEventListener("click", loadFeedbacks);
document.getElementById("feedbackSearchInput").addEventListener("input", renderFeedbacks);
document.getElementById("feedbackStatusFilter").addEventListener("change", renderFeedbacks);

async function loadEnquiries() {
  rows.innerHTML = '<tr><td colspan="6" class="empty-cell">Loading enquiries...</td></tr>';
  try {
    const data = await api("/api/admin/enquiries");
    allEnquiries = data.enquiries;
    document.getElementById("totalCount").textContent = data.stats.total;
    document.getElementById("pendingCount").textContent = data.stats.pending;
    document.getElementById("contactedCount").textContent = data.stats.contacted;
    document.getElementById("completedCount").textContent = data.stats.completed;
    renderEnquiries();
  } catch (error) {
    rows.innerHTML = `<tr><td colspan="6" class="empty-cell">${escapeHtml(error.message)}</td></tr>`;
  }
}
function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}
function renderEnquiries() {
  const query = document.getElementById("searchInput").value.toLowerCase();
  const status = document.getElementById("statusFilter").value;
  const filtered = allEnquiries.filter(item => {
    const searchable = `${item.name} ${item.phone} ${item.email} ${item.service}`.toLowerCase();
    return searchable.includes(query) && (status === "All" || item.status === status);
  });
  if (!filtered.length) {
    rows.innerHTML = '<tr><td colspan="6" class="empty-cell">No enquiries found. New customer requests will appear here.</td></tr>';
    return;
  }
  rows.innerHTML = filtered.map(item => {
    const date = new Date(item.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    const statusClass = item.status.toLowerCase();
    return `<tr>
      <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.type)}</small></td>
      <td>${escapeHtml(item.phone)}<small>${escapeHtml(item.email || "No email provided")}</small></td>
      <td>${escapeHtml(item.service)}<small>${escapeHtml(item.preferredDate || item.message || "No extra details")}</small></td>
      <td>${date}</td>
      <td><select class="status-select" data-id="${item._id}" aria-label="Update status">
        ${["Pending","Contacted","Completed"].map(s => `<option ${item.status === s ? "selected" : ""}>${s}</option>`).join("")}
      </select></td>
      <td><button class="delete-btn" data-delete="${item._id}">Delete</button></td>
    </tr>`;
  }).join("");
  rows.querySelectorAll(".status-select").forEach(select => {
    select.addEventListener("change", async () => {
      try {
        await api(`/api/admin/enquiries/${select.dataset.id}`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
        await loadEnquiries();
      } catch (error) { document.getElementById("dashboardFeedback").textContent = error.message; }
    });
  });
  rows.querySelectorAll("[data-delete]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Delete this enquiry permanently?")) return;
      try {
        await api(`/api/admin/enquiries/${button.dataset.delete}`, { method: "DELETE" });
        await loadEnquiries();
      } catch (error) { document.getElementById("dashboardFeedback").textContent = error.message; }
    });
  });
}

async function loadFeedbacks() {
  const rows = document.getElementById("feedbackRows");
  rows.innerHTML = '<tr><td colspan="6" class="empty-cell">Loading feedback...</td></tr>';
  try {
    const data = await api("/api/admin/feedbacks");
    allFeedbacks = data.feedbacks;
    document.getElementById("feedbackTotal").textContent = data.stats.total;
    document.getElementById("feedbackNew").textContent = data.stats.new;
    document.getElementById("feedbackReviewed").textContent = data.stats.reviewed;
    document.getElementById("feedbackAverage").textContent = data.stats.averageRating;
    renderFeedbacks();
  } catch (error) {
    rows.innerHTML = `<tr><td colspan="6" class="empty-cell">${escapeHtml(error.message)}</td></tr>`;
  }
}
function renderFeedbacks() {
  const query = document.getElementById("feedbackSearchInput").value.toLowerCase();
  const status = document.getElementById("feedbackStatusFilter").value;
  const filtered = allFeedbacks.filter(item => {
    const searchable = `${item.name} ${item.email} ${item.service} ${item.message}`.toLowerCase();
    return searchable.includes(query) && (status === "All" || item.status === status);
  });
  if (!filtered.length) {
    document.getElementById("feedbackRows").innerHTML = '<tr><td colspan="6" class="empty-cell">No feedback found. Customer submissions will appear here.</td></tr>';
    return;
  }
  document.getElementById("feedbackRows").innerHTML = filtered.map(item => {
    const date = new Date(item.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    const stars = "★".repeat(item.rating) + "☆".repeat(5 - item.rating);
    return `<tr>
      <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.email || "No email provided")}</small></td>
      <td><span class="stars">${stars}</span><small>${item.rating}/5</small></td>
      <td><span class="feedback-message">${escapeHtml(item.message)}</span><small>${escapeHtml(item.service)}</small></td>
      <td>${date}</td>
      <td><select class="status-select" data-feedback-id="${item._id}" aria-label="Update feedback status">
        ${["New","Reviewed","Archived"].map(s => `<option ${item.status === s ? "selected" : ""}>${s}</option>`).join("")}
      </select></td>
      <td><button class="delete-btn" data-feedback-delete="${item._id}">Delete</button></td>
    </tr>`;
  }).join("");
  document.querySelectorAll("[data-feedback-id]").forEach(select => {
    select.addEventListener("change", async () => {
      try {
        await api(`/api/admin/feedbacks/${select.dataset.feedbackId}`, { method: "PATCH", body: JSON.stringify({ status: select.value }) });
        await loadFeedbacks();
      } catch (error) { document.getElementById("feedbackDashboardFeedback").textContent = error.message; }
    });
  });
  document.querySelectorAll("[data-feedback-delete]").forEach(button => {
    button.addEventListener("click", async () => {
      if (!confirm("Delete this feedback permanently?")) return;
      try {
        await api(`/api/admin/feedbacks/${button.dataset.feedbackDelete}`, { method: "DELETE" });
        await loadFeedbacks();
      } catch (error) { document.getElementById("feedbackDashboardFeedback").textContent = error.message; }
    });
  });
}
checkSession();
