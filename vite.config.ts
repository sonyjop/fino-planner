import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { APP_NAME } from './src/config/app';
import { basePath } from './src/config/basePath';

// Fills %APP_NAME% placeholders in index.html so the tab title comes from the
// same constant as the in-app labels.
function appNameHtml(): Plugin {
  return {
    name: 'app-name-html',
    transformIndexHtml: (html) => html.replaceAll('%APP_NAME%', APP_NAME),
  };
}

// Only the app's own files may load or be fetched (architecture.md §10), plus what Google sign-in
// through Firebase needs: its script (apis.google.com), the Google APIs it calls, and the
// project's auth domain, which hosts the sign-in frame. GitHub Pages can't send headers, so the
// policy travels as a meta tag.
function contentSecurityPolicy(authDomain: string): string {
  return [
    "default-src 'self'",
    "script-src 'self' https://apis.google.com",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self' https://*.googleapis.com https://${authDomain}`,
    `frame-src https://${authDomain}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

// Builds only: the dev server's hot reload relies on inline scripts.
function contentSecurityPolicyPlugin(policy: string): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig((env) => {
  // The Firebase web config of the project this mode builds against (.env, or .env.prod).
  const { VITE_FIREBASE_AUTH_DOMAIN: authDomain } = loadEnv(env.mode, '.', 'VITE_');
  if (!authDomain) throw new Error(`VITE_FIREBASE_AUTH_DOMAIN is not set for mode "${env.mode}" (.env files)`);
  return {
    base: basePath(env),
    plugins: [react(), appNameHtml(), contentSecurityPolicyPlugin(contentSecurityPolicy(authDomain))],
  };
});
