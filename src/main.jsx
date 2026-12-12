import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

document.title = "Cellar Agent";
createRoot(document.getElementById("root")).render(<App />);
