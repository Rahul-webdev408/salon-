const RESEND_API_URL = "https://api.resend.com/emails";
const DEFAULT_TIMEOUT_MS = 10000;

function isValidEmail(value) {
  if (typeof value !== "string") return false;
  const parts = value.split("@");
  return parts.length === 2
    && parts[0].length > 0
    && parts[1].includes(".")
    && !parts[1].startsWith(".")
    && !parts[1].endsWith(".")
    && !value.includes(" ");
}

function extractEmail(value) {
  const match = String(value).match(/<([^>]+)>/);
  return match ? match[1].trim() : String(value).trim();
}

function readEmailConfig() {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (process.env.RESEND_FROM || "").trim();
  const to = (process.env.ENQUIRY_EMAIL || "").trim();
  const fromEmail = extractEmail(from);
  const missing = [];

  if (typeof fetch !== "function") missing.push("Node 18+ (fetch)");
  if (!apiKey) missing.push("RESEND_API_KEY");
  if (!from) missing.push("RESEND_FROM");
  else if (!isValidEmail(fromEmail)) missing.push("RESEND_FROM");
  if (!to) missing.push("ENQUIRY_EMAIL");
  else if (!isValidEmail(to)) missing.push("ENQUIRY_EMAIL");

  return {
    isReady: missing.length === 0,
    missing,
    apiKey,
    from,
    to
  };
}

function getEmailConfig() {
  const { apiKey, ...publicConfig } = readEmailConfig();
  return publicConfig;
}

function buildEnquiryEmail(enquiry, customerEmail) {
  const requestType = enquiry.type === "appointment" ? "Appointment" : "Enquiry";
  const subject = enquiry.type === "appointment"
    ? "New GlowAura Salon appointment request"
    : "New GlowAura Salon enquiry";
  const text = [
    `Name: ${enquiry.name}`,
    `Phone: ${enquiry.phone}`,
    `Email: ${enquiry.email || "Not provided"}`,
    `Service: ${enquiry.service}`,
    `Preferred date: ${enquiry.preferredDate || "Not provided"}`,
    `Request type: ${requestType}`,
    "",
    "Message:",
    enquiry.message || "No message provided."
  ].join("\n");

  return { subject, text, replyTo: customerEmail || "" };
}

async function sendEnquiryEmail(enquiry, customerEmail, options = {}) {
  const config = readEmailConfig();
  if (!config.isReady) {
    const error = new Error("Email notifications are not configured.");
    error.code = "RESEND_NOT_CONFIGURED";
    throw error;
  }

  const { subject, text, replyTo } = buildEnquiryEmail(enquiry, customerEmail);
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0
    ? options.timeoutMs
    : DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        from: config.from,
        to: [config.to],
        subject,
        text,
        ...(replyTo ? { reply_to: replyTo } : {})
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      const error = new Error(`Resend API returned HTTP ${response.status}.`);
      error.code = `RESEND_HTTP_${response.status}`;
      throw error;
    }

    const data = await response.json().catch(() => null);
    return data && data.id ? data.id : null;
  } catch (error) {
    if (error && error.cause && error.cause.code && !error.code) {
      error.code = error.cause.code;
    }
    if (error && error.name === "AbortError" && !error.code) {
      error.code = "RESEND_TIMEOUT";
      error.message = "Resend API request timed out.";
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  buildEnquiryEmail,
  getEmailConfig,
  isValidEmail,
  sendEnquiryEmail
};