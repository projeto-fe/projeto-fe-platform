import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // O padrão é 1 MB, menos do que uma foto de celular. 4,5 MB é o teto de
    // corpo de requisição numa função da Vercel.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
