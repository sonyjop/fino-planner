import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { APP_NAME, APP_SLUG } from './src/config/app';

// Fills %APP_NAME% placeholders in index.html so the tab title comes from the
// same constant as the in-app labels.
function appNameHtml(): Plugin {
  return {
    name: 'app-name-html',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
  };
}

// Only the app's own files may load or be fetched (architecture.md §10). F1b adds the Firebase
// origins it needs. GitHub Pages can't send headers, so the policy travels as a meta tag.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// Builds only: the dev server's hot reload relies on inline scripts.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

// GitHub Pages serves project sites from /<repo-name>/, so the production
// build needs that base path; local dev stays at '/'.
export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? `/${APP_SLUG}/` : '/',
  plugins: [react(), appNameHtml(), contentSecurityPolicy()],
}));
