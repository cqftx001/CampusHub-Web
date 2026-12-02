import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    proxy: {
      "/api": {
        target: "http://localhost:8080",
        changeOrigin: true,
      },
      // STOMP over WebSocket. Not changeOrigin: the backend checks the
      // browser Origin against campushub.messaging.allowed-origins.
      "/ws": {
        target: "http://localhost:8080",
        ws: true,
      },
    },
  },
});