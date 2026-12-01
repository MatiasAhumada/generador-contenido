import type { NextConfig } from "next";

const nextConfig: NextConfig = {};
const isolatedDirectory = process.env.STUDIO_NEXT_DIST_DIR;

if (isolatedDirectory) nextConfig.distDir = isolatedDirectory;

export default nextConfig;
