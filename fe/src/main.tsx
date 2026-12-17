import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@nazarudin94/framerbac-frontend/styles.css";
import App from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
