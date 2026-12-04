import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";
const isCfPages = process.env.CF_PAGES === "1";

const nextConfig: NextConfig = {
  output: "export",
  basePath: isProd && !isCfPages ? "/Xeroc-Utility" : "",
  trailingSlash: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      canvas: false,
      encoding: false,
      sharp: false,
      "onnxruntime-node": false,
    };
    config.experiments = {
      ...config.experiments,
      asyncWebAssembly: true,
      layers: true,
    };
    return config;
  },
};

export default nextConfig;
