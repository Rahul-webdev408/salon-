const loginPanel = document.getElementById("loginPanel");
const dashboard = document.getElementById("dashboard");
const loginForm = document.getElementById("loginForm");
const loginFeedback = document.getElementById("loginFeedback");
const rows = document.getElementById("enquiryRows");
let allEnquiries = [];

function showDashboard(name) {
  loginPanel.hidden = true;
  dashboard.hidden = false;
  document.getElementById("welcomeText").textContent = `Welcome, ${name}. Here are your latest customer requests.`;
  loadEnquiries();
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
checkSession();
