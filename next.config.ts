import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 這個專案的雲端硬碟上層資料夾也有 node_modules/package-lock.json，
  // Next.js 會誤判成 workspace root 而不小心解析到上層的套件；固定指到本專案根目錄避免混用。
  turbopack: {
    root: path.resolve(__dirname),
  },
};

export default nextConfig;
