import { prepareImportedPaths, buildImportedObjectSpecs } from '../../src/app/utils/shapeImport.js';
import { parseShapesFile, computePathsBBox, pathToSvgPathD } from '../../src/app/utils/svgImport.js';

function drawing(entities, tables = []) {
  return [
    ...tables, 0, 'SECTION', 2, 'ENTITIES', ...entities, 0, 'ENDSEC', 0, 'EOF',
  ].join('\r\n');
}

function read(entities, tables) {
  return parseShapesFile(drawing(entities, tables), 'drawing.dxf');
}

test('a clipped plate retains its orientation, dimensions, colors and circular bore through import', () => {
  const text = drawing([
    0, 'LWPOLYLINE', 8, 'Plate', 62, 1, 90, 5, 70, 1,
    10, 0, 20, 20,
    10, 35, 20, 20,
    10, 40, 20, 15,
    10, 40, 20, 0,
    10, 0, 20, 0,
    0, 'CIRCLE', 8, 'Bore', 62, 5, 10, 10, 20, 10, 40, 3,
  ]);
  const result = parseShapesFile(text, 'PLATE.DXF');
  expect(result.error).toBeNull();
  expect(result.warning).toBeNull();
  const [plate, bore] = result.paths;
  expect(plate.closed).toBe(true);
  expect(plate.segments[1].end).toEqual({ x: 40, y: -15 });
  expect(computePathsBBox(result.paths)).toEqual({ minX: 0, maxX: 40, minY: -20, maxY: -0 });
  expect(computePathsBBox([bore])).toEqual({ minX: 7, maxX: 13, minY: -13, maxY: -7 });
  expect(pathToSvgPathD(bore)).toContain(' C ');
  const paths = prepareImportedPaths(result.paths, { scale: 1, offsetX: 0, offsetY: 0, tolerance: 0.1 });
  const objects = buildImportedObjectSpecs(paths, {
    strokeActions: { '#ff0000': { action: 'Drawing' }, '#0000ff': { action: 'Drawing' } },
  });
  expect(objects.map(object => object.type)).toEqual(['Drawing', 'Drawing']);
  expect(objects[0].props.strokes[0]).toEqual([0,-20, 35,-20, 40,-15, 40,0, 0,0, 0,-20]);
  const circle = objects[1].props.strokes[0];
  expect(circle.length).toBeGreaterThan(8);
  expect(circle.slice(-2)).toEqual(circle.slice(0, 2));
});

test('an arc crossing zero degrees stays on the intended side of its center', () => {
  const { paths } = read([0,'ARC', 10,0, 20,0, 40,10, 50,315, 51,45]);
  const arc = paths[0].segments[0];
  expect(arc.theta1 - arc.theta0).toBeCloseTo(Math.PI / 2);
  expect(paths[0].start.y).toBeCloseTo(Math.sqrt(50));
  expect(arc.end.y).toBeCloseTo(-Math.sqrt(50));
  expect(computePathsBBox(paths).maxX).toBeCloseTo(10);
});

test.each(['POLYLINE', 'LWPOLYLINE'])('%s honors the signed bulge on its closing edge', type => {
  const vertices = type === 'POLYLINE'
    ? [0,'VERTEX', 10,0, 20,0, 0,'VERTEX', 10,4, 20,0, 42,-1, 0,'SEQEND']
    : [90,2, 10,0, 20,0, 10,4, 20,0, 42,-1];
  const { paths } = read([0,type, 70,1, ...vertices]);
  const arc = paths[0].segments[1];
  expect(arc.type).toBe('A');
  expect(arc.end).toEqual(paths[0].start);
  expect(arc.theta1 - arc.theta0).toBeCloseTo(-Math.PI);
  expect(computePathsBBox(paths).maxY).toBeCloseTo(2);
});

test('layers supply stroke colors, true color overrides layers, hidden and paper-space entities are excluded', () => {
  const tables = [0,'SECTION', 2,'TABLES', 0,'TABLE', 2,'LAYER',
    0,'LAYER', 2,'Plate', 62,3, 0,'LAYER', 2,'Hidden', 62,-2, 0,'ENDTAB', 0,'ENDSEC'];
  const line = [0,'LINE', 10,0, 20,2, 11,2, 21,3];
  const { paths, warning } = read([
    ...line,8,'plate', ...line,8,'Plate',420,0x404040, ...line,8,'Hidden', ...line,67,1,
    0,'INSERT', 2,'Bolt', 0,'TEXT', 1,'Note',
  ], tables);
  expect(paths).toHaveLength(2);
  expect(paths[0].stroke).toEqual({r: 0, g: 1, b: 0, a: 1});
  expect(paths[1].stroke.r).toBeCloseTo(64 / 255);
  expect(warning).toMatch(/1 INSERT, 1 TEXT/);
});

test('binary, truncated and unsupported-only files return actionable errors and no paths', () => {
  for (const [text, error] of [
    ['AutoCAD Binary DXF\r\n\x1a\0', /ASCII/],
    [drawing([0,'POLYLINE']), /sequence end/],
    [drawing([0,'LINE',10,'invalid',20,1,11,0,21,1]), /numeric/],
    [drawing([0,'SPLINE']), /No supported/],
    [drawing([]).replace('EOF', ''), /Invalid group/],
  ]) {
    const result = parseShapesFile(text, 'sample.dxf');
    expect(result.paths).toEqual([]);
    expect(result.error).toMatch(error);
  }
});

test('a repeated closing vertex from a legacy exporter creates no extra edge', () => {
  const { paths } = read([0, 'POLYLINE', 70, 1,
    0, 'VERTEX', 10, 0, 20, 0, 0, 'VERTEX', 10, 5, 20, 0,
    0, 'VERTEX', 10, 5, 20, 5, 0, 'VERTEX', 10, 0, 20, 0, 0, 'SEQEND']);
  expect(paths[0].segments).toHaveLength(3);
});

const ellipse = [0, 'ELLIPSE', 10, 20, 20, 10, 11, 4, 21, 3, 40, 0.5];
const tau = 2 * Math.PI;

test('a rotated full ellipse retains its axes, bounds and closed glass boundary', () => {
  const result = read([...ellipse, 41, 0, 42, tau]);
  expect(result.warning).toBeNull();
  const [path] = result.paths;
  expect(path.closed).toBe(true);
  expect(path.start).toEqual({ x: 24, y: -13 });
  expect(path.segments[0].end).toEqual(path.start);
  const bounds = computePathsBBox([path]);
  expect(bounds.maxX).toBeCloseTo(20 + Math.hypot(4, 1.5), 10);
  expect(bounds.minY).toBeCloseTo(-10 - Math.hypot(3, 2), 10);
  const paths = prepareImportedPaths([path], { scale: 1, offsetX: 0, offsetY: 0, tolerance: 0 });
  const [glass] = buildImportedObjectSpecs(paths, { outlineActions: { '#000000': { action: 'CurveGlass' } } });
  expect(glass.type).toBe('CurveGlass');
  expect(glass.props.points[0].a1).toEqual(path.start);
  const { a1, c1 } = glass.props.points[0];
  // The initial tangent is the reflected minor axis (-1.5, -2).
  expect((c1.x - a1.x) / (c1.y - a1.y)).toBeCloseTo(0.75, 10);
  expect(c1.y).toBeLessThan(a1.y);
});

test.each([1, -1])('elliptical arc wraps through zero with extrusion Z=%i', normal => {
  const { paths } = read([...ellipse, 41, 1.5 * Math.PI, 42, Math.PI / 2, 230, normal]);
  const [path] = paths;
  const [arc] = path.segments;
  expect(path.closed).toBe(false);
  expect(arc.theta1 - arc.theta0).toBeCloseTo(Math.PI, 10);
  expect(path.start.x).toBeCloseTo(20 + normal * 1.5, 10);
  expect(path.start.y).toBeCloseTo(-10 + normal * 2, 10);
  expect(arc.end.x).toBeCloseTo(20 - normal * 1.5, 10);
  expect(arc.end.y).toBeCloseTo(-10 - normal * 2, 10);
});

function spline(controls, knots, flags = 8) {
  return [
    0, 'SPLINE', 70, flags, 71, 3, 72, knots.length, 73, controls.length,
    ...knots.flatMap(k => [40, k]),
    ...controls.flatMap(([x, y, z = 0]) => [10, x, 20, y, 30, z]),
  ];
}

function sampleCubic(start, segment, t) {
  const s = 1 - t;
  const coord = key => s**3 * start[key] + 3*s*s*t * segment.c1[key] +
    3*s*t*t * segment.c2[key] + t**3 * segment.end[key];
  return [coord('x'), coord('y')];
}

test('ordinary cubic spline with a repeated nonuniform knot matches its B-spline basis', () => {
  const controls = [[0, 0], [1, 3], [2, 0], [5, 6], [7, 0], [9, 3]];
  const result = read(spline(controls, [0, 0, 0, 0, 1, 1, 3, 3, 3, 3]));
  expect(result.warning).toBeNull();
  const [path] = result.paths;
  expect(path.closed).toBe(false);
  expect(path.segments).toHaveLength(2);
  const [first, second] = path.segments;
  // Independent values from the Cox-de Boor basis on [0,1] and [1,3].
  expect(sampleCubic(path.start, first, 0.25)).toEqual([0.75, -83/64]);
  expect(sampleCubic(path.start, first, 0.5)).toEqual([1.5, -11/8]);
  expect(first.end).toEqual({ x: 3, y: -2 });
  expect(sampleCubic(first.end, second, 0.5)).toEqual([6, -23/8]);
  expect(sampleCubic(first.end, second, 0.75)).toEqual([7.5, -137/64]);
});

test('a periodic cubic with unclamped knots closes with matching tangents', () => {
  const square = [[0, 0], [6, 0], [6, 6], [0, 6]];
  const controls = [...square, ...square.slice(0, 3)];
  const { paths } = read(spline(controls, Array.from({ length: 11 }, (_, i) => i), 11));
  const [path] = paths;
  expect(path.closed).toBe(true);
  expect(path.segments).toHaveLength(4);
  const last = path.segments[3];
  expect(last.end).toEqual(path.start);
  for (const coord of ['x', 'y']) {
    expect(last.end[coord] - last.c2[coord]).toBeCloseTo(path.segments[0].c1[coord] - path.start[coord], 10);
  }
});

test('a discontinuous cubic produces separate paths without adding a connecting segment', () => {
  const controls = [[0, 0], [1, 1], [2, 1], [3, 0], [6, 0], [7, 1], [8, 1], [9, 0]];
  const { paths } = read(spline(controls, [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]));
  expect(paths.map(p => [p.start.x, p.segments[0].end.x])).toEqual([[0, 3], [6, 9]]);
});

test('unsupported spline and ellipse variants are reported alongside usable geometry', () => {
  const knots = [0, 0, 0, 0, 1, 1, 1, 1];
  const controls = [[1, 2], [2, 4], [3, 6], [4, 8]];
  const result = read([
    ...ellipse,
    ...ellipse, 210, 1, 220, 0, 230, 1,
    ...spline(controls, knots, 12), 41, 1, 41, 2, 41, 2, 41, 1,
    ...spline([...controls.slice(0, 3), [4, 8, 5]], knots),
    ...spline(controls, [0, 0, 0, 0, -1, 1, 1, 1]),
    0, 'SPLINE', 71, 5,
    0, 'SPLINE', 71, 3, 11, 1, 21, 2,
  ]);
  expect(result.paths).toHaveLength(1);
  expect(result.warning).toMatch(/1 ELLIPSE, 5 SPLINE/);
});
