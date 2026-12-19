import * as Canvas from '../index';

test('exports', () => {
  expect(Object.keys(Canvas).sort()).toEqual(['drawScene', 'renderScene']);
});
