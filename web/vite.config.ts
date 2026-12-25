import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const src = (path: string) => fileURLToPath(new URL(`./src/${path}`, import.meta.url));

export default defineConfig({
  // Read .env files from the project root so the frontend shares the same
  // keys as the Go server (Clerk, etc.).
  envDir: "..",
  plugins: [react(), tailwindcss()],
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: src("shims/link.tsx") },
      { find: /^next\/image$/, replacement: src("shims/image.tsx") },
      { find: /^next\/navigation$/, replacement: src("shims/navigation.ts") },
      { find: /^@clerk\/nextjs\/legacy$/, replacement: src("shims/clerk-legacy.ts") },
      { find: /^@clerk\/nextjs$/, replacement: src("shims/clerk.ts") },
      { find: /^@\//, replacement: src("") },
    ],
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: { "/api": "http://127.0.0.1:8080" },
  },
  build: { outDir: "dist", emptyOutDir: true },
});
