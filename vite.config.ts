import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");

  const backendUrl =
    env.VITE_DEV_BACKEND_URL || "http://187.127.128.38:5055";

  const verifyBackendCertificate = backendUrl.startsWith("https://");
  const allowedHosts = (env.VITE_ALLOWED_HOSTS || "")
    .split(",")
    .map((host) => host.trim())
    .filter(Boolean);

  return {
    plugins: [react()],

    server: {
      host: true,
      port: 5173,

      allowedHosts,

      proxy: {
        "/react/api": {
          ws: true,
          target: backendUrl,
          changeOrigin: true,
          secure: verifyBackendCertificate,
        },

        "/shop": {
          target: backendUrl,
          changeOrigin: true,
          secure: verifyBackendCertificate,
        },

        "/static": {
          target: backendUrl,
          changeOrigin: true,
          secure: verifyBackendCertificate,
        },
      },
    },
  };
});
