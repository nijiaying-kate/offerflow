import { brandName } from "./brand";
import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles.css";
import "./appearance.css";
import "./dashboard.css";

document.title = brandName;
createRoot(document.getElementById("root")).render(<App />);
