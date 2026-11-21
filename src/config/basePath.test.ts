import { describe, expect, it } from 'vitest';
import { basePath } from './basePath';

describe('basePath', () => {
  it('puts every real build under the GitHub Pages path, whatever its mode', () => {
    expect(basePath({ command: 'build', mode: 'production' })).toBe('/fino-planner/');
    expect(basePath({ command: 'build', mode: 'prod' })).toBe('/fino-planner/');
  });

  it('previews a build under the same path it was built with', () => {
    expect(basePath({ command: 'serve', mode: 'production', isPreview: true })).toBe('/fino-planner/');
  });

  it('keeps the dev server at the root', () => {
    expect(basePath({ command: 'serve', mode: 'development' })).toBe('/');
  });

  it('keeps the e2e build and preview at the root', () => {
    expect(basePath({ command: 'build', mode: 'e2e' })).toBe('/');
    expect(basePath({ command: 'serve', mode: 'e2e', isPreview: true })).toBe('/');
  });
});
