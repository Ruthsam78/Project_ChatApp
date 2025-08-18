// ------------------- IMPORTS -------------------
require("dotenv").config();
const express = require("express");
const http = require("http");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const cors = require("cors");
const { Server } = require("socket.io");
const jwt = require("jsonwebtoken");
const path = require("path");
const fs = require("fs");

const User = require("./model/DB.js");
const Chat = require("./model/Chat.js");

// ------------------- CONFIG -------------------
const app = express();
const NODE_ENV = process.env.NODE_ENV || "development";
const PORT = process.env.PORT || 8500;
const MONGODB_URI =
  process.env.MONGODB_URI ||
  "mongodb+srv://ruthranu072:nIC4LPHwnlhDtKgS@cluster0.pypzxgc.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0";
const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-here";
const PROD_ALLOWED_ORIGINS = ["http://localhost:3000", "http://localhost:5500"];

// ------------------- MIDDLEWARE -------------------
app.use(express.json());
const corsOptions =
  NODE_ENV === "production"
    ? {
        origin: (origin, cb) =>
          !origin || PROD_ALLOWED_ORIGINS.includes(origin)
            ? cb(null, true)
            : cb(new Error("CORS not allowed")),
        methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
        credentials: true,
      }
    : { origin: "*", methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"], allowedHeaders: ["Content-Type", "Authorization"], credentials: true };
app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

// Logger
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// ------------------- STATIC FILES -------------------
const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir));

// ------------------- MONGO CONNECTION -------------------
mongoose
  .connect(MONGODB_URI)
  .then(() => console.log("✅ MongoDB Connected"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// ------------------- HELPERS -------------------
async function generateUserId() {
  let userId;
  let exists = true;
  while (exists) {
    userId = Math.floor(1000000000 + Math.random() * 9000000000).toString();
    const user = await User.findOne({ userId });
    if (!user) exists = false;
  }
  return userId;
}

function generateToken(user) {
  return jwt.sign({ userId: user.userId, email: user.email }, JWT_SECRET, { expiresIn: "1d" });
}

const authenticate = (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return res.status(401).json({ message: "Authentication required" });
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    next();
  } catch (error) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
};

// ------------------- HEALTH -------------------
app.get("/api/health", (_req, res) => res.json({ status: "ok", env: NODE_ENV }));

// ------------------- AUTH ROUTES -------------------
app.post("/api/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ message: "All fields are required" });

    const existingUser = await User.findOne({ email });
    if (existingUser) return res.status(409).json({ message: "Email already registered" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = await generateUserId();
    const user = new User({ name, email, password: hashedPassword, userId, contacts: [] });
    await user.save();

    const token = generateToken(user);
    res.status(201).json({ message: "Signup successful", user: { name, email, userId }, token });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

app.post("/api/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: "Email and password are required" });

    const user = await User.findOne({ email });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });

    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(401).json({ message: "Invalid credentials" });

    const token = generateToken(user);
    res.status(200).json({ message: "Login successful", user: { name: user.name, email, userId: user.userId }, token });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

app.get("/api/verify-token", authenticate, async (req, res) => {
  try {
    const user = await User.findOne({ userId: req.userId }).select("-password -_id -__v");
    if (!user) return res.status(404).json({ message: "User not found" });
    res.status(200).json(user);
  } catch (error) {
    res.status(401).json({ message: "Invalid or expired token" });
  }
});

// ------------------- CONTACT ROUTES -------------------
app.post("/api/contacts", authenticate, async (req, res) => {
  try {
    const { contactUserId } = req.body;
    if (!contactUserId) return res.status(400).json({ message: "contactUserId required" });
    if (contactUserId === req.userId) return res.status(400).json({ message: "Cannot add yourself" });

    const user = await User.findOne({ userId: req.userId });
    if (!user) return res.status(404).json({ message: "User not found" });

    const contact = await User.findOne({ userId: contactUserId }).select("name userId");
    if (!contact) return res.status(404).json({ message: "Contact not found" });

    if (!user.contacts.includes(contactUserId)) {
      user.contacts.push(contactUserId);
      await user.save();
    }

    // Determine if contact is online
    const isOnline = onlineUsers.has(contactUserId);

    res.status(200).json({ message: "Contact added", contact: { ...contact.toObject(), online: isOnline } });
  } catch (err) {
    console.error("Add contact error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

app.get("/api/contacts", authenticate, async (req, res) => {
  try {
    const user = await User.findOne({ userId: req.userId });
    const contacts = await User.find({ userId: { $in: user.contacts } }).select("name userId");
    // Add online status
    const contactsWithStatus = contacts.map(c => ({ ...c.toObject(), online: onlineUsers.has(c.userId) }));
    res.json(contactsWithStatus);
  } catch (err) {
    console.error("Fetch contacts error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// ------------------- CHAT ROUTES -------------------
app.get("/api/chats/:user1/:user2", authenticate, async (req, res) => {
  try {
    const { user1, user2 } = req.params;
    if (!user1 || !user2) return res.status(400).json({ message: "Invalid user IDs" });
    if (req.userId !== user1 && req.userId !== user2) return res.status(403).json({ message: "Unauthorized access" });

    const chats = await Chat.find({
      $or: [
        { fromUserId: user1, toUserId: user2 },
        { fromUserId: user2, toUserId: user1 },
      ],
    }).sort({ timestamp: 1 });

    res.json(chats);
  } catch (error) {
    console.error("Chat history error:", error);
    res.status(500).json({ message: "Internal server error" });
  }
});

app.post("/api/chats", authenticate, async (req, res) => {
  try {
    const { fromUserId, toUserId, message, timestamp } = req.body;
    if (!fromUserId || !toUserId || !message) return res.status(400).json({ message: "Invalid data" });
    const chat = new Chat({ fromUserId, toUserId, message, timestamp: timestamp || new Date() });
    await chat.save();
    res.status(201).json(chat);
  } catch (err) {
    console.error("Save chat error:", err);
    res.status(500).json({ message: "Internal server error" });
  }
});

// ------------------- SOCKET.IO -------------------
const server = http.createServer(app);

const io = new Server(server, {
  cors: NODE_ENV === "production"
    ? { origin: PROD_ALLOWED_ORIGINS, methods: ["GET", "POST"], credentials: true }
    : { origin: "*", methods: ["GET", "POST"], credentials: true },
});

const onlineUsers = new Map();

io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Authentication error"));
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    socket.userId = decoded.userId;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});

io.on("connection", (socket) => {
  if (!onlineUsers.has(socket.userId)) onlineUsers.set(socket.userId, new Set());
  onlineUsers.get(socket.userId).add(socket.id);

  if (onlineUsers.get(socket.userId).size === 1) {
    socket.broadcast.emit("user-online", { userId: socket.userId });
  }

  socket.on("privateMessage", async ({ fromUserId, toUserId, message, timestamp }) => {
    try {
      if (fromUserId !== socket.userId) return;

      const chat = new Chat({ fromUserId, toUserId, message, timestamp: timestamp || new Date() });
      await chat.save();

      const payload = { fromUserId, toUserId, message, timestamp: chat.timestamp };
      const recipientSockets = onlineUsers.get(toUserId);
      if (recipientSockets) for (const sid of recipientSockets) io.to(sid).emit("privateMessage", payload);

      socket.emit("privateMessage", payload);
    } catch (err) {
      socket.emit("error", { message: "Failed to send message" });
    }
  });

  socket.on("typing", ({ fromUserId, toUserId }) => {
    if (fromUserId !== socket.userId) return;
    const recipientSockets = onlineUsers.get(toUserId);
    if (recipientSockets) for (const sid of recipientSockets) io.to(sid).emit("user-typing", { fromUserId });
  });

  socket.on("disconnect", () => {
    const set = onlineUsers.get(socket.userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        onlineUsers.delete(socket.userId);
        socket.broadcast.emit("user-offline", { userId: socket.userId });
      }
    }
  });
});

// ------------------- FALLBACK -------------------
app.get("*", (req, res) => {
  const indexPath = path.join(publicDir, "index.html");
  if (fs.existsSync(indexPath)) res.sendFile(indexPath);
  else res.status(404).json({ message: "Route not found" });
});

// ------------------- START SERVER -------------------
server.listen(PORT, () => console.log(`🚀 Server running on http://localhost:${PORT} (${NODE_ENV})`));
