import { getCursorMargin, getScrollLeftToShow } from '../scroll-to-cursor';

describe('getScrollLeftToShow', () => {
  const view = { scrollLeft: 100, clientWidth: 200 };

  test("doesn't scroll when the span shows with its margin", () => {
    expect(getScrollLeftToShow(view, 150, 151, 20)).toBe(100);
    expect(getScrollLeftToShow(view, 120, 121, 20)).toBe(100);
    expect(getScrollLeftToShow(view, 279, 280, 20)).toBe(100);
  });

  test('scrolls just enough to show the span past the right edge', () => {
    expect(getScrollLeftToShow(view, 299, 300, 20)).toBe(120);
    expect(getScrollLeftToShow(view, 999, 1000, 20)).toBe(820);
  });

  test('scrolls just enough to show the span past the left edge', () => {
    expect(getScrollLeftToShow(view, 110, 111, 20)).toBe(90);
    expect(getScrollLeftToShow(view, 0, 1, 20)).toBe(0);
  });

  test('never scrolls before the start', () => {
    expect(getScrollLeftToShow(view, 5, 6, 20)).toBe(0);
  });

  test("shrinks the margin when the view can't fit it on both sides", () => {
    // A 21px-wide view, scrolled to the start, and a 1px cursor at 100-101,
    // past its right edge. A 20px margin on both sides would need a view
    // 20 + 1 + 20 = 41px wide, so the margin shrinks to (21 - 1) / 2 = 10px.
    const narrow = { scrollLeft: 0, clientWidth: 21 };
    // Scrolling to 90 shows 90-111: 10px, the cursor, then 10px.
    expect(getScrollLeftToShow(narrow, 100, 101, 20)).toBe(90);
    // With the full 20px margin, it would scroll to 101 + 20 - 21 = 100,
    // putting the cursor at the left edge with no margin there. The next call
    // would then scroll back left to make room, and so on. With the shrunk
    // margin, the next call leaves the view where it is.
    expect(
      getScrollLeftToShow({ ...narrow, scrollLeft: 90 }, 100, 101, 20),
    ).toBe(90);
  });
});

describe('getCursorMargin', () => {
  test('is half an em, but at most a quarter of the width', () => {
    expect(getCursorMargin(64, 1000)).toBe(32);
    expect(getCursorMargin(64, 100)).toBe(25);
  });
});
