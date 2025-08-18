import axios from "axios";

const API_BASE = "http://localhost:8200/api";

export const getToken = () => localStorage.getItem("token");

export const api = axios.create({
  baseURL: API_BASE,
  headers: {
    Authorization: `Bearer ${getToken()}`,
    "Content-Type": "application/json",
  },
});
