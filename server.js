const path = require("path");
const envPath = path.join(__dirname, ".env");
require("dotenv").config({ path: envPath });

const express = require("express");
const mongoose = require("mongoose");
const session = require("express-session");
const MongoStore = require("connect-mongo");
const bcrypt = require("bcryptjs");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const nodemailer = require("nodemailer");

const app = express();
app.set("trust proxy", 1);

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

const PORT = process.env.PORT || 3004;
const smtpPort = Number(process.env.SMTP_PORT || "465");
const smtpPortValid = Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort <= 65535;
const enquiryEmail = process.env.ENQUIRY_EMAIL ? process.env.ENQUIRY_EMAIL.trim() : "";
const enquiryEmailValid = isValidEmail(enquiryEmail);
const emailTransporter = smtpPortValid && process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS
  ? nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  })
  : null;
const mailDeliveryReady = Boolean(emailTransporter && enquiryEmailValid);

function envState(key) {
  if (!Object.prototype.hasOwnProperty.call(process.env, key)) return "unset";
  return process.env[key] ? "set" : "empty";
}

if (!emailTransporter) {
  console.warn(`Email notifications are not configured. Checked ${envPath} (SMTP_HOST: ${envState("SMTP_HOST")}, SMTP_USER: ${envState("SMTP_USER")}, SMTP_PASS: ${envState("SMTP_PASS")}, SMTP_PORT: ${envState("SMTP_PORT")}). Set these variables in that file to receive enquiry emails.`);
} else if (!enquiryEmailValid) {
  console.warn(`ENQUIRY_EMAIL is missing or invalid. Checked ${envPath} (ENQUIRY_EMAIL: ${envState("ENQUIRY_EMAIL")}). Enquiries will be saved, but email notifications are disabled.`);
}


function errorLabel(error) {
  if (!error) return "UnknownError";

  return `${error.name || "Error"}: ${error.message || "No error message"}`;
}


app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "20kb" }));
app.use(express.urlencoded({ extended: true, limit: "20kb" }));

const sessionOptions = {
  secret: process.env.SESSION_SECRET || "development-only-change-this-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 1000 * 60 * 60 * 8
  }
};

if (process.env.MONGODB_URI) {
  sessionOptions.store = MongoStore.create({ mongoUrl: process.env.MONGODB_URI });
}
app.use(session(sessionOptions));

const enquirySchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  email: { type: String, trim: true, lowercase: true, maxlength: 120, default: "" },
  service: { type: String, trim: true, maxlength: 80, default: "General Enquiry" },
  preferredDate: { type: String, trim: true, default: "" },
  message: { type: String, trim: true, maxlength: 1000, default: "" },
  type: { type: String, enum: ["enquiry", "appointment"], default: "enquiry" },
  status: { type: String, enum: ["Pending", "Contacted", "Completed"], default: "Pending" }
}, { timestamps: true });

const adminSchema = new mongoose.Schema({
  name: String,
  email: { type: String, unique: true, lowercase: true },
  passwordHash: String
}, { timestamps: true });

const Enquiry = mongoose.model("Enquiry", enquirySchema);
const feedbackSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 80 },
  email: { type: String, trim: true, lowercase: true, maxlength: 120, default: "" },
  rating: { type: Number, required: true, min: 1, max: 5 },
  service: { type: String, trim: true, maxlength: 80, default: "General" },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  status: { type: String, enum: ["New", "Reviewed", "Archived"], default: "New" }
}, { timestamps: true });
const Feedback = mongoose.model("Feedback", feedbackSchema);
const Admin = mongoose.model("Admin", adminSchema);

const publicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many submissions. Please try again later." }
});

const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many feedback submissions. Please try again later." }
});

function requireAdmin(req, res, next) {
  if (!req.session.adminId) {
    return res.status(401).json({ message: "Please log in as an administrator." });
  }
  next();
}

app.post("/api/enquiries", publicLimiter, async (req, res) => {
  try {
    const { name, phone, email, service, preferredDate, message, type } = req.body;
    if (!name?.trim() || !phone?.trim()) {
      return res.status(400).json({ message: "Name and phone number are required." });
    }
    if (!/^[0-9+\-\s()]{7,20}$/.test(phone.trim())) {
      return res.status(400).json({ message: "Please enter a valid phone number." });
    }
    const customerEmail = email ? String(email).trim() : "";
    if (customerEmail && !isValidEmail(customerEmail)) {
      return res.status(400).json({ message: "Please enter a valid email address." });
    }
    if (customerEmail.length > 120) {
      return res.status(400).json({ message: "Email address is too long." });
    }

    let enquiry;
    try {
      enquiry = await Enquiry.create({
        name, phone, email: customerEmail, service, preferredDate, message,
        type: type === "appointment" ? "appointment" : "enquiry"
      });
    } catch (error) {
      if (error && error.name === "ValidationError") {
        return res.status(400).json({ message: "Some details are invalid. Please check your form and try again." });
      }
      console.error(`Enquiry save failed: ${errorLabel(error)}`);
      return res.status(500).json({ message: "Could not save your request. Please try again." });
    }

    const countAfterSave = await Enquiry.countDocuments();
    console.log(`[enquiry-save] model=${Enquiry.modelName} collection=${Enquiry.collection.name} database=${mongoose.connection.name} host=${mongoose.connection.host}:${mongoose.connection.port} id=${enquiry._id} count_after_save=${countAfterSave}`);

    if (!mailDeliveryReady) {
      return res.status(201).json({
        message: "Thank you! Your enquiry has been saved successfully.",
        id: enquiry._id
      });
    }

    try {
      await emailTransporter.sendMail({
        from: process.env.SMTP_FROM || process.env.SMTP_USER,
        to: enquiryEmail,
        replyTo: customerEmail || undefined,
        subject: "New GlowAura Salon appointment request",
        text: [
          `Name: ${enquiry.name}`,
          `Phone: ${enquiry.phone}`,
          `Email: ${enquiry.email || "Not provided"}`,
          `Service: ${enquiry.service}`,
          `Preferred date: ${enquiry.preferredDate || "Not provided"}`,
          `Request type: ${enquiry.type}`,
          "",
          "Message:",
          enquiry.message || "No message provided."
        ].join("\n")
      });
    } catch (emailError) {
      console.error(`Enquiry saved, but email delivery failed: enquiry=${enquiry._id} code=${emailError && emailError.code ? emailError.code : "unknown"}`);
      return res.status(201).json({
        message: "Thank you! Your enquiry has been saved successfully. If you don't hear from us soon, please contact the salon by phone.",
        id: enquiry._id
      });
    }

    res.status(201).json({ message: "Thank you! Your request has been sent to the salon.", id: enquiry._id });
  } catch (error) {
    console.error(`Enquiry request failed: ${errorLabel(error)}`);
    res.status(500).json({ message: "Could not send your request. Please try again." });
  }
});

app.post("/api/feedback", feedbackLimiter, async (req, res) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({ message: "Invalid request." });
    }
    const { name, email, rating, service, message } = req.body;
    const customerName = String(name || "").trim();
    const customerEmail = email ? String(email).trim() : "";
    const feedbackMessage = String(message || "").trim();
    const selectedService = service ? String(service).trim() : "General";

    if (typeof rating !== "string" && typeof rating !== "number") {
      return res.status(400).json({ message: "Please choose a rating between 1 and 5 stars." });
    }
    const ratingValue = Number(rating);
    if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) {
      return res.status(400).json({ message: "Please choose a rating between 1 and 5 stars." });
    }
    if (!customerName) {
      return res.status(400).json({ message: "Name is required." });
    }
    if (customerName.length > 80) {
      return res.status(400).json({ message: "Name is too long." });
    }
    if (!feedbackMessage) {
      return res.status(400).json({ message: "Feedback message is required." });
    }
    if (feedbackMessage.length > 1000) {
      return res.status(400).json({ message: "Feedback message is too long." });
    }
    if (customerEmail && !isValidEmail(customerEmail)) {
      return res.status(400).json({ message: "Please enter a valid email address." });
    }
    if (customerEmail.length > 120) {
      return res.status(400).json({ message: "Email address is too long." });
    }
    if (selectedService.length > 80) {
      return res.status(400).json({ message: "Service name is too long." });
    }

    let feedback;
    try {
      feedback = await Feedback.create({
        name: customerName,
        email: customerEmail,
        rating: ratingValue,
        service: selectedService || "General",
        message: feedbackMessage
      });
    } catch (error) {
      if (error && error.name === "ValidationError") {
        return res.status(400).json({ message: "Some details are invalid. Please check your form and try again." });
      }
      console.error(`Feedback save failed: ${errorLabel(error)}`);
      return res.status(500).json({ message: "Could not save your feedback. Please try again." });
    }

    if (mailDeliveryReady) {
      try {
        await emailTransporter.sendMail({
          from: process.env.SMTP_FROM || process.env.SMTP_USER,
          to: enquiryEmail,
          subject: "New GlowAura customer feedback",
          text: [
            `Name: ${feedback.name}`,
            `Email: ${feedback.email || "Not provided"}`,
            `Rating: ${feedback.rating}/5`,
            `Service: ${feedback.service}`,
            "",
            "Message:",
            feedback.message
          ].join("\n")
        });
      } catch (emailError) {
        console.error(`Feedback saved, but email delivery failed: feedback=${feedback._id} code=${emailError && emailError.code ? emailError.code : "unknown"}`);
      }
    }

    res.status(201).json({ message: "Thank you! Your feedback has been submitted.", id: feedback._id });
  } catch (error) {
    console.error(`Feedback request failed: ${errorLabel(error)}`);
    res.status(500).json({ message: "Could not submit your feedback. Please try again." });
  }
});

app.post("/api/admin/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    const admin = await Admin.findOne({ email });
    if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
      return res.status(401).json({ message: "Incorrect email or password." });
    }
    req.session.adminId = admin._id.toString();
    req.session.adminName = admin.name;
    res.json({ message: "Login successful.", name: admin.name });
  } catch (error) {
    console.error(`Login error: ${errorLabel(error)}`);
    res.status(500).json({ message: "Login failed. Please try again." });
  }
});

app.get("/api/admin/me", requireAdmin, (req, res) => {
  res.json({ name: req.session.adminName });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out." });
  });
});

app.get("/api/admin/enquiries", requireAdmin, async (req, res) => {
  try {
    const enquiries = await Enquiry.find().sort({ createdAt: -1 }).lean();
    console.log(`[admin-enquiries] model=${Enquiry.modelName} collection=${Enquiry.collection.name} database=${mongoose.connection.name} returned=${enquiries.length}`);
    const total = enquiries.length;
    const pending = enquiries.filter(item => item.status === "Pending").length;
    const contacted = enquiries.filter(item => item.status === "Contacted").length;
    const completed = enquiries.filter(item => item.status === "Completed").length;
    res.json({ enquiries, stats: { total, pending, contacted, completed } });
  } catch (error) {
    res.status(500).json({ message: "Could not load enquiries." });
  }
});

app.patch("/api/admin/enquiries/:id", requireAdmin, async (req, res) => {
  const allowed = ["Pending", "Contacted", "Completed"];
  if (!allowed.includes(req.body.status)) {
    return res.status(400).json({ message: "Invalid enquiry status." });
  }
  try {
    const enquiry = await Enquiry.findByIdAndUpdate(
      req.params.id, { status: req.body.status }, { new: true, runValidators: true }
    );
    if (!enquiry) return res.status(404).json({ message: "Enquiry not found." });
    res.json({ message: "Status updated.", enquiry });
  } catch {
    res.status(400).json({ message: "Invalid enquiry ID." });
  }
});

app.delete("/api/admin/enquiries/:id", requireAdmin, async (req, res) => {
  try {
    const deleted = await Enquiry.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Enquiry not found." });
    res.json({ message: "Enquiry deleted." });
  } catch {
    res.status(400).json({ message: "Invalid enquiry ID." });
  }
});

app.get("/api/admin/feedbacks", requireAdmin, async (req, res) => {
  try {
    const feedbacks = await Feedback.find().sort({ createdAt: -1 }).lean();
    const total = feedbacks.length;
    const newCount = feedbacks.filter(item => item.status === "New").length;
    const reviewed = feedbacks.filter(item => item.status === "Reviewed").length;
    const rated = feedbacks.filter(item => Number.isFinite(item.rating));
    const averageRating = rated.length ? rated.reduce((sum, item) => sum + item.rating, 0) / rated.length : 0;
    res.json({
      feedbacks,
      stats: {
        total,
        new: newCount,
        reviewed,
        archived: total - newCount - reviewed,
        averageRating: Number(averageRating.toFixed(2))
      }
    });
  } catch (error) {
    res.status(500).json({ message: "Could not load feedback." });
  }
});

app.patch("/api/admin/feedbacks/:id", requireAdmin, async (req, res) => {
  const allowed = ["New", "Reviewed", "Archived"];
  const status = req.body && typeof req.body === "object" ? req.body.status : undefined;
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: "Invalid feedback status." });
  }
  try {
    const feedback = await Feedback.findByIdAndUpdate(
      req.params.id, { status }, { new: true, runValidators: true }
    );
    if (!feedback) return res.status(404).json({ message: "Feedback not found." });
    res.json({ message: "Status updated.", feedback });
  } catch {
    res.status(400).json({ message: "Invalid feedback ID." });
  }
});

app.delete("/api/admin/feedbacks/:id", requireAdmin, async (req, res) => {
  try {
    const deleted = await Feedback.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ message: "Feedback not found." });
    res.json({ message: "Feedback deleted." });
  } catch {
    res.status(400).json({ message: "Invalid feedback ID." });
  }
});

app.use(express.static(path.join(__dirname, "public")));
app.get("/admin", (req, res) => res.sendFile(path.join(__dirname, "public", "admin.html")));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

async function start() {
  try {

const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error("MONGODB_URI is missing in Render Environment Variables");
}

await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB.");
    console.log(`[db] host=${mongoose.connection.host}:${mongoose.connection.port} database=${mongoose.connection.name} enquiryCollection=${Enquiry.collection.name} adminCollection=${Admin.collection.name} feedbackCollection=${Feedback.collection.name}`);

    const email = (process.env.ADMIN_EMAIL || "admin@glowaura.com").toLowerCase();
    const password = process.env.ADMIN_PASSWORD || "ChangeThisPassword123!";
    let admin = await Admin.findOne({ email });
    if (!admin) {
      const passwordHash = await bcrypt.hash(password, 12);
      admin = await Admin.create({
        name: process.env.ADMIN_NAME || "GlowAura Admin",
        email,
        passwordHash
      });
      console.log("Created admin account.");
      if (!process.env.ADMIN_PASSWORD) console.warn("IMPORTANT: Change the default admin password in your .env file.");
    }

    app.listen(PORT, () => console.log(`GlowAura is running at http://localhost:${PORT}`));
  } catch (error) {
    console.error(`Server could not start: ${errorLabel(error)}`);
    process.exit(1);
  }
}
start();
