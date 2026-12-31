import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router-dom";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "./projects/elysium/context/ElysiumAuthContext.jsx";
import { SocketProvider } from "./projects/elysium/context/ElysiumSocketContext.jsx";
import { ThemeProvider } from "./context/ThemeContext";

import "./index.css";
import "./typography.css";

import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <HashRouter>
      <ThemeProvider>
        <AuthProvider>
          <SocketProvider>
            <App />
            <Toaster
              position="top-right"
              containerStyle={{
                top: "12px",
                right: "12px",
              }}
              toastOptions={{
                duration: 3000,
                style: {
                  background: "#fff",
                  color: "#222",
                  boxShadow: "0 4px 20px rgba(0, 0, 0, 0.1)",
                  borderRadius: "10px",
                  padding: "12px 16px",
                  fontSize: "14px",
                },
                success: {
                  iconTheme: { primary: "rgb(199, 0, 0)", secondary: "#fff" },
                },
                error: {
                  iconTheme: { primary: "rgb(199, 0, 0)", secondary: "#fff" },
                },
              }}
            />
          </SocketProvider>
        </AuthProvider>
      </ThemeProvider>
    </HashRouter>
  </StrictMode>,
);
