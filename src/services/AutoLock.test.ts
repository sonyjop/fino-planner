// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAutoLock } from './AutoLock';

const MINUTE = 60_000;

function setVisibility(state: 'hidden' | 'visible') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('auto-lock', () => {
  let onLock: ReturnType<typeof vi.fn>;
  let stop: () => void;

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-11-02T10:00:00+05:30') });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    onLock = vi.fn();
    stop = startAutoLock({ onLock });
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
  });

  it('locks after 10 minutes without a tap, key press or scroll', () => {
    vi.advanceTimersByTime(9 * MINUTE + 59_000);
    expect(onLock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15_000);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it.each([
    ['a tap', () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['a key press', () => document.body.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true }))],
    ['a scroll inside a list', () => {
      const list = document.body.appendChild(document.createElement('div'));
      list.dispatchEvent(new Event('scroll'));
    }],
  ])('%s starts the 10 minutes again', (_, act) => {
    vi.advanceTimersByTime(9 * MINUTE);
    act();
    vi.advanceTimersByTime(9 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
    vi.advanceTimersByTime(MINUTE + 15_000);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it('stays unlocked when the app comes back within 5 minutes', () => {
    setVisibility('hidden');
    vi.advanceTimersByTime(4 * MINUTE + 59_000);
    setVisibility('visible');
    expect(onLock).not.toHaveBeenCalled();
  });

  it('counts coming back as activity, so time in the background is not idle time', () => {
    vi.advanceTimersByTime(8 * MINUTE);
    setVisibility('hidden');
    vi.advanceTimersByTime(4 * MINUTE);
    setVisibility('visible');
    vi.advanceTimersByTime(9 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
  });

  it('locks on coming back after 5 minutes or more in the background', () => {
    setVisibility('hidden');
    vi.advanceTimersByTime(5 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(onLock).toHaveBeenCalledOnce();
  });

  it('leaves the idle check alone while in the background', () => {
    setVisibility('hidden');
    vi.advanceTimersByTime(30 * MINUTE);
    expect(onLock).not.toHaveBeenCalled();
  });

  it('locks only once', () => {
    vi.advanceTimersByTime(11 * MINUTE);
    setVisibility('hidden');
    vi.advanceTimersByTime(6 * MINUTE);
    setVisibility('visible');
    vi.advanceTimersByTime(20 * MINUTE);
    expect(onLock).toHaveBeenCalledOnce();
  });

  it('does nothing once stopped', () => {
    stop();
    vi.advanceTimersByTime(20 * MINUTE);
    setVisibility('hidden');
    vi.advanceTimersByTime(6 * MINUTE);
    setVisibility('visible');
    expect(onLock).not.toHaveBeenCalled();
  });
});
