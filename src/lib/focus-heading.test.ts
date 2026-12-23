import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import {
  focusArrivingHeading,
  type Heading,
  HEADING_WAIT_MS,
  type HeadingPage,
} from './focus-heading';

type FakeHeading = Heading & { focus: Mock<Heading['focus']> };

function heading(): FakeHeading {
  return { tabIndex: 0, focus: vi.fn<Heading['focus']>() };
}

/** A content area whose `h1`s the test swaps, as the page transition does. */
function fakePage(initial: FakeHeading[]) {
  let shown = initial;
  const changes = new Set<() => void>();
  const acts = new Set<() => void>();
  const page: HeadingPage<FakeHeading> = {
    headings: () => shown,
    onChange: (listener) => {
      changes.add(listener);
      return () => changes.delete(listener);
    },
    onPersonActs: (listener) => {
      acts.add(listener);
      return () => acts.delete(listener);
    },
  };
  return {
    page,
    show: (next: FakeHeading[]) => {
      shown = next;
      changes.forEach((run) => run());
    },
    personActs: () => acts.forEach((run) => run()),
    listeners: () => changes.size + acts.size,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('focusArrivingHeading (the new page heading takes the focus, PLAN 7.2)', () => {
  it('never focuses the heading of the page that is leaving', () => {
    const leaving = heading();
    const area = fakePage([leaving]);
    focusArrivingHeading(area.page);
    area.show([leaving]);
    expect(leaving.focus).not.toHaveBeenCalled();
  });

  it('focuses the heading of the arriving page once it is shown', () => {
    const leaving = heading();
    const arriving = heading();
    const area = fakePage([leaving]);
    focusArrivingHeading(area.page);
    area.show([]);
    area.show([arriving]);
    expect(arriving.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(arriving.tabIndex).toBe(-1);
    expect(area.listeners()).toBe(0);
  });

  it('still focuses a heading that takes seconds to arrive (lazy route on a slow phone)', () => {
    const arriving = heading();
    const area = fakePage([heading()]);
    focusArrivingHeading(area.page);
    vi.advanceTimersByTime(HEADING_WAIT_MS - 1);
    area.show([arriving]);
    expect(arriving.focus).toHaveBeenCalledOnce();
  });

  it('gives up after the wait, so a late page does not steal the focus', () => {
    const late = heading();
    const area = fakePage([heading()]);
    focusArrivingHeading(area.page);
    vi.advanceTimersByTime(HEADING_WAIT_MS);
    area.show([late]);
    expect(late.focus).not.toHaveBeenCalled();
    expect(area.listeners()).toBe(0);
  });

  it('waits longer when the caller says the page may take longer (the panel after joining)', () => {
    const late = heading();
    const area = fakePage([heading()]);
    focusArrivingHeading(area.page, HEADING_WAIT_MS * 6);
    vi.advanceTimersByTime(HEADING_WAIT_MS + 2_000);
    area.show([late]);
    expect(late.focus).toHaveBeenCalledOnce();
  });

  it('gives up when the person acts first', () => {
    const arriving = heading();
    const area = fakePage([heading()]);
    focusArrivingHeading(area.page);
    area.personActs();
    area.show([arriving]);
    expect(arriving.focus).not.toHaveBeenCalled();
  });

  it('stops when the route changes again (effect cleanup)', () => {
    const arriving = heading();
    const area = fakePage([heading()]);
    const stop = focusArrivingHeading(area.page);
    stop();
    area.show([arriving]);
    expect(arriving.focus).not.toHaveBeenCalled();
    expect(area.listeners()).toBe(0);
  });
});
