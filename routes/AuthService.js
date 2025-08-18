// AuthService.js

const API_BASE_URL = "http://localhost:8500/api";

const AuthService = {
  // -------------------- AUTH STATE --------------------
  getToken: () => localStorage.getItem("authToken"),
  getUserId: () => localStorage.getItem("userId"),
  isLoggedIn: () => !!localStorage.getItem("authToken"),

  saveAuth: ({ token, user }) => {
    localStorage.setItem("authToken", token);
    localStorage.setItem("userId", user.userId);
  },

  logout: () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userId");
    console.log("Logged out successfully");
  },

  // -------------------- TOKEN VERIFICATION --------------------
  verifyToken: async (token = AuthService.getToken()) => {
    if (!token) throw new Error("No token available");

    try {
      const res = await fetch(`${API_BASE_URL}/verify-token`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Token verification failed");
      return data;
    } catch (error) {
      console.error("Token verification error:", error);
      throw error;
    }
  },

  // -------------------- LOGIN --------------------
  login: async ({ email, password }) => {
    try {
      const res = await fetch(`${API_BASE_URL}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Login failed");
      AuthService.saveAuth({ token: data.token, user: data.user });
      return data;
    } catch (err) {
      console.error("Login error:", err);
      throw err;
    }
  },

  // -------------------- SIGNUP --------------------
  signup: async ({ name, email, password }) => {
    try {
      const res = await fetch(`${API_BASE_URL}/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Signup failed");
      AuthService.saveAuth({ token: data.token, user: data.user });
      return data;
    } catch (err) {
      console.error("Signup error:", err);
      throw err;
    }
  },

  // -------------------- AUTH FETCH --------------------
  authFetch: async (url, options = {}) => {
    const token = AuthService.getToken();
    if (!token) throw new Error("Not authenticated");

    const res = await fetch(url, {
      ...options,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Request failed");
    return data;
  },
};

export default AuthService;
