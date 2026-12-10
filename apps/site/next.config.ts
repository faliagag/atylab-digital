import type { NextConfig } from 'next';

/**
 * Sitio institucional estático: se exporta a HTML (carpeta `out/`) y lo sirve Nginx.
 * No tiene servidor, API ni datos de usuarios.
 */
const config: NextConfig = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
};
export default config;
