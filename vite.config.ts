import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.JOUMBLE_LOCAL_WEB_PORT || 15173),
    strictPort: true,
    proxy: {
      "/api": `http://127.0.0.1:${process.env.JOUMBLE_LOCAL_API_PORT || 18788}`,
    },
  },
  build: {
    outDir: "dist",
    // Fonts must remain self-hosted assets under the strict font-src CSP.
    assetsInlineLimit: 0,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: (id: string) =>
          id.includes("node_modules/@supabase/")
            ? "supabase"
            : /node_modules\/(react|react-dom|react-router)\//.test(id)
              ? "react"
              : undefined,
      },
    },
  },
});
