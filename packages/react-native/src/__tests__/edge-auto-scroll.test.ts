import { EDGE_ZONE, getEdgeSpeed, MAX_EDGE_SPEED } from '../edge-auto-scroll';

describe('getEdgeSpeed', () => {
  test("doesn't scroll away from the edges", () => {
    expect(getEdgeSpeed(EDGE_ZONE, 300)).toBe(0);
    expect(getEdgeSpeed(150, 300)).toBe(0);
    expect(getEdgeSpeed(300 - EDGE_ZONE, 300)).toBe(0);
  });

  test('scrolls towards the nearer edge, faster nearer it', () => {
    expect(getEdgeSpeed(EDGE_ZONE / 2, 300)).toBe(-MAX_EDGE_SPEED / 2);
    expect(getEdgeSpeed(0, 300)).toBe(-MAX_EDGE_SPEED);
    expect(getEdgeSpeed(300 - (EDGE_ZONE * 3) / 4, 300)).toBe(
      MAX_EDGE_SPEED / 4,
    );
    expect(getEdgeSpeed(300, 300)).toBe(MAX_EDGE_SPEED);
  });

  test("doesn't go past full speed beyond the edge", () => {
    expect(getEdgeSpeed(-50, 300)).toBe(-MAX_EDGE_SPEED);
    expect(getEdgeSpeed(400, 300)).toBe(MAX_EDGE_SPEED);
  });

  test('uses a quarter of a narrow view as the zone', () => {
    expect(getEdgeSpeed(10, 80)).toBe(-MAX_EDGE_SPEED / 2);
    expect(getEdgeSpeed(40, 80)).toBe(0);
  });
});
