import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// 子路径部署时将此值改为例如 "/Minecraft-Map-Art/"。
export default defineConfig({
  base: "/",
  plugins: [react()],
  test: {
    environment: "node",
  },
});
