import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

/**
 * Exposes ONLY the public Supabase connection values to browser code.
 * Server-only secrets (SUPABASE_SECRET_KEY / service role, DATABASE_URL,
 * Paystack, R2 keys) are never read or defined here.
 */
function resolvePublicSupabase(mode: string): {url: string; anonKey: string} {
  const fileEnv = loadEnv(mode, process.cwd(), '');
  const url = (
    process.env.VITE_SUPABASE_URL ??
    fileEnv.VITE_SUPABASE_URL ??
    fileEnv.SUPABASE_URL ??
    ''
  ).trim();
  // Publishable/anon key only. The saved project secret may be named
  // PUBLISHABLE_KEY (or UPABASE_PUBLISHABLE_KEY in a generated env file).
  const candidate = (
    process.env.VITE_SUPABASE_ANON_KEY ??
    fileEnv.VITE_SUPABASE_ANON_KEY ??
    fileEnv.SUPABASE_PUBLISHABLE_KEY ??
    fileEnv.UPABASE_PUBLISHABLE_KEY ??
    ''
  ).trim();
  const looksSecret =
    candidate.startsWith('sb_secret_') ||
    candidate.includes('service_role') ||
    candidate === (process.env.SUPABASE_SECRET_KEY ?? '\u0000');
  return {
    url: /^https?:\/\/.+/i.test(url) ? url.replace(/\/+$/, '') : '',
    anonKey: candidate && !looksSecret ? candidate : '',
  };
}

export default defineConfig(({mode}) => {
  const publicSupabase = resolvePublicSupabase(mode);
  return {
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(publicSupabase.url),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(publicSupabase.anonKey),
    },
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
