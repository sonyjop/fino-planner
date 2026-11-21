import { APP_SLUG } from './app';

/** The e2e build and preview are served from the root of localhost. */
const ROOT_MODES = ['e2e'];

/**
 * GitHub Pages serves a project site from /<repo-name>/, so every real build, and the preview of
 * one, needs that base path whatever its mode (`production`, `prod`, …). Only the dev server and
 * the e2e mode stay at '/'.
 */
export function basePath({ command, mode, isPreview }: { command: 'build' | 'serve'; mode: string; isPreview?: boolean }): string {
  const serving = command === 'serve' && !isPreview;
  if (serving || ROOT_MODES.includes(mode)) return '/';
  return `/${APP_SLUG}/`;
}
