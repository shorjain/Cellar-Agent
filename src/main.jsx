import React from "react";
import { createRoot } from "react-dom/client";
import business from "../shared/business.config.js";
import App from "./App.jsx";
import "./styles.css";

const r = document.documentElement.style;
r.setProperty("--primary", business.theme.primary);
r.setProperty("--accent", business.theme.accent);
r.setProperty("--dark", business.theme.dark);
r.setProperty("--light", business.theme.light);
document.title = business.name;

createRoot(document.getElementById("root")).render(<App />);
