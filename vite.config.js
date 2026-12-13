import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    // During `npm run dev`, send API calls to the Node server (`npm start` in another terminal).
    proxy: { "/api": "http://localhost:3000" },
  },
});
