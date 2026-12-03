import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toast } from "@heroui/react";
import "../app/globals.css";
import { StoxApp } from "@/components/StoxApp";

const root = document.getElementById("root");
if (!root) throw new Error("Desktop root element is missing.");

createRoot(root).render(
  <StrictMode>
    <StoxApp />
    <Toast.Provider placement="bottom end" maxVisibleToasts={4} />
  </StrictMode>
);
