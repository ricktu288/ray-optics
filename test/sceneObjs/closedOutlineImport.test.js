import { collectShapeColors, buildImportedObjectSpecs } from '../../src/app/utils/shapeImport.js';

const red = { r: 1, g: 0, b: 0, a: 1 };
const outline = {
  start: { x: 0, y: 0 },
  segments: [{ type: 'L', end: { x: 4, y: 0 } }, { type: 'L', end: { x: 2, y: 3 } }],
  closed: true, stroke: red, fill: null, sourceId: 'lens',
};
const open = { ...outline, closed: false };
const filled = { ...outline, fill: red, stroke: null };

test('same-color open strokes, closed outlines and fills have independent assignments', () => {
  const { strokes, outlines, fills } = collectShapeColors([open, outline, filled]);
  for (const group of [strokes, outlines, fills]) {
    expect(group).toHaveLength(1);
    expect(group[0]).toMatchObject({ key: '#ff0000', count: 1 });
  }
  const objects = buildImportedObjectSpecs([open, outline, filled], {
    strokeActions: { '#ff0000': { action: 'Drawing' } },
    outlineActions: { '#ff0000': { action: 'CurveGlass', refIndex: 1.63, cauchyB: 0.008 } },
    fillActions: { '#ff0000': { action: 'CurveGrinGlass' } },
  });
  expect(objects.map(obj => obj.type)).toEqual(['Drawing', 'CurveGlass', 'CurveGrinGlass']);
  expect(objects[1].props).toMatchObject({ name: 'lens', refIndex: 1.63, cauchyB: 0.008 });
});

test('GRIN glass is available for unfilled outlines, including unpainted SVG geometry', () => {
  const path = { ...outline, stroke: null };
  const { outlines } = collectShapeColors([path, outline]);
  const outlineActions = Object.fromEntries(outlines.map(({ key }) => [key, { action: 'CurveGrinGlass' }]));
  const objects = buildImportedObjectSpecs([path, outline, open], { outlineActions });
  expect(objects.map(obj => obj.type)).toEqual(['CurveGrinGlass', 'CurveGrinGlass']);
});

test('an explicit ignore for a closed outline takes precedence over the shared stroke color', () => {
  const objects = buildImportedObjectSpecs([outline, open], {
    strokeActions: { '#ff0000': { action: 'CurveMirror' } },
    outlineActions: { '#ff0000': { action: 'none' } },
  });
  expect(objects).toHaveLength(1);
  expect(objects[0].props.isClosed).toBe(false);
});

test('a closed cubic with one anchor and non-collinear controls can enclose glass', () => {
  const loop = {
    ...outline,
    segments: [{ type: 'C', c1: { x: 10, y: 0 }, c2: { x: 0, y: 10 }, end: outline.start }],
  };
  const objects = buildImportedObjectSpecs([loop], { outlineActions: { '#ff0000': { action: 'CurveGlass' } } });
  expect(objects).toHaveLength(1);
  expect(objects[0].props.points).toEqual([{ a1: loop.start, c1: loop.segments[0].c1, c2: loop.segments[0].c2 }]);
});
