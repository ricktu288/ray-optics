/*
 * Copyright 2026 The Ray Optics Simulation authors and contributors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// DXF stores alternating group-code and value lines. Code 0 starts a record.
// Keep tags in order: a polyline's optional bulge belongs to the preceding vertex.
function* records(text) {
  const lines = text.trimEnd().split(/\r\n|\n|\r/);
  let record;
  for (let i = 0; i < lines.length; i += 2) {
    const codeText = lines[i].trim();
    if (!/^\d+$/.test(codeText) || i + 1 === lines.length) {
      throw new Error('Invalid group at line ' + (i + 1) + '.');
    }
    const code = Number(codeText);
    const value = lines[i + 1].trim();
    if (code === 0) {
      if (record) yield record;
      record = { type: value, tags: [] };
    } else if (record && code !== 999) {
      record.tags.push([code, value]);
    }
  }
  if (record) yield record;
}

function field(record, code) {
  return record.tags.find(tag => tag[0] === code)?.[1];
}

function numeric(value) {
  const n = Number(value);
  if (value === '' || !Number.isFinite(n)) throw new Error('Invalid numeric coordinate or attribute.');
  return n;
}

function point(record, xCode) {
  return { x: numeric(field(record, xCode)), y: numeric(field(record, xCode + 10)) };
}

// AutoCAD Color Index: 24 hues, each with five brightnesses and two saturations.
// Index 7 adapts to the background. Start with black for the light preview;
// Drawing already adjusts imported colors for the actual scene background.
function indexedRgb(index) {
  if (index < 10) return [0, 0xff0000, 0xffff00, 0x00ff00, 0x00ffff, 0x0000ff, 0xff00ff, 0, 0x808080, 0xc0c0c0][index];
  if (index >= 250) return [51, 91, 132, 173, 214, 255][index - 250] * 0x010101;
  const hue = Math.floor((index - 10) / 10) / 4;
  const value = [1, 0.8, 0.6, 0.5, 0.3][Math.floor(index % 10 / 2)];
  const saturation = index % 2 ? 0.5 : 1;
  const channel = offset => {
    const k = (offset + hue) % 6;
    return Math.floor(255 * value * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (channel(5) << 16) | (channel(3) << 8) | channel(1);
}

function rgb(record, inherited = 0) {
  const trueColor = field(record, 420);
  if (trueColor !== undefined) return numeric(trueColor);
  const index = Math.abs(Number(field(record, 62)));
  return index >= 1 && index <= 255 ? indexedRgb(index) : inherited;
}

function lightweightVertices(record) {
  const vertices = [];
  let vertex;
  for (const [code, value] of record.tags) {
    if (code === 10) {
      vertex = { x: numeric(value) };
      vertices.push(vertex);
    } else if (vertex && code === 20) {
      vertex.y = numeric(value);
    } else if (vertex && code === 42) {
      vertex.bulge = numeric(value);
    }
  }
  if (vertices.length !== numeric(field(record, 90)) || vertices.some(v => v.y === undefined)) {
    throw new Error('Incomplete LWPOLYLINE.');
  }
  return vertices;
}

// A bulge is tan(signed included angle / 4) in CAD coordinates.
function polylineSegment(from, to, map, xSign) {
  const end = map(to);
  const bulge = from.bulge;
  if (!bulge) return { type: 'L', end };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const offset = (1 / bulge - bulge) / 4;
  const center = { x: from.x + dx / 2 - dy * offset, y: from.y + dy / 2 + dx * offset };
  const radius = Math.hypot(from.x - center.x, from.y - center.y);
  const theta0 = Math.atan2(from.y - center.y, from.x - center.x);
  return {
    type: 'A', center: map(center), mat: { a: xSign * radius, b: 0, c: 0, d: -radius },
    theta0, theta1: theta0 + 4 * Math.atan(bulge), end,
  };
}

// On a nonempty knot span [u,v], the four Bézier points of a cubic
// B-spline are its blossom at (u,u,u), (u,u,v), (u,v,v), (v,v,v).
// This is de Boor interpolation with one parameter per stage. The active
// knot intervals all contain [u,v], even when adjacent knots repeat.
function cubicBlossom(controls, knots, span, parameters) {
  const first = span - 3;
  const points = controls.slice(first, span + 1);
  for (let stage = 1; stage <= 3; stage++) {
    for (let j = 3; j >= stage; j--) {
      const i = first + j;
      const low = knots[i];
      const high = knots[i + 4 - stage];
      const t = (parameters[stage - 1] - low) / (high - low);
      points[j] = {
        x: (1 - t) * points[j - 1].x + t * points[j].x,
        y: (1 - t) * points[j - 1].y + t * points[j].y,
      };
    }
  }
  return points[3];
}

function splinePaths(record) {
  if (Number(field(record, 71)) !== 3) return [];
  const knots = [];
  const controls = [];
  const weights = [];
  let control;
  for (const [code, value] of record.tags) {
    if (code === 40) knots.push(numeric(value));
    if (code === 41) weights.push(numeric(value));
    if (code === 10) {
      control = { x: numeric(value), z: 0 };
      controls.push(control);
    } else if (code === 20 && control) {
      control.y = -numeric(value);
    } else if (code === 30 && control) {
      control.z = numeric(value);
    }
  }
  // Fit-point-only splines need interpolation. Unequal weights need
  // rational Béziers or an additional approximation step.
  if (controls.length < 4 || controls.some(p => p.y === undefined || p.z !== controls[0].z)) return [];
  if (weights.length && (weights.length !== controls.length || weights.some(w => w !== weights[0] || w <= 0))) return [];
  if (numeric(field(record, 73) ?? controls.length) !== controls.length ||
      numeric(field(record, 72) ?? knots.length) !== knots.length ||
      knots.length !== controls.length + 4) return [];
  if (knots.some((k, i) => k < knots[i - 1] || k === knots[i - 4])) return [];

  const paths = [];
  let path;
  for (let span = 3; span < controls.length; span++) {
    const u = knots[span];
    const v = knots[span + 1];
    if (u === v) continue;
    // An interior knot of multiplicity four can disconnect a cubic spline.
    if (!path || knots[span - 3] === u) {
      path = { start: cubicBlossom(controls, knots, span, [u, u, u]), segments: [], closed: false };
      paths.push(path);
    }
    path.segments.push({
      type: 'C',
      c1: cubicBlossom(controls, knots, span, [u, u, v]),
      c2: cubicBlossom(controls, knots, span, [u, v, v]),
      end: cubicBlossom(controls, knots, span, [v, v, v]),
    });
  }
  const flags = Number(field(record, 70));
  if (paths.length === 1) path.closed = Boolean(flags & 3); // Closed or periodic.
  return paths;
}

function arcPath(center, mat, theta0, theta1, closed) {
  const at = angle => ({
    x: center.x + mat.a * Math.cos(angle) + mat.b * Math.sin(angle),
    y: center.y + mat.c * Math.cos(angle) + mat.d * Math.sin(angle),
  });
  const start = at(theta0);
  const end = closed ? start : at(theta1);
  return { start, segments: [{ type: 'A', center, mat, theta0, theta1, end }], closed };
}

function entityPaths(record, legacyVertices) {
  if (record.type === 'LINE') {
    // LINE endpoints already use world coordinates.
    if (Number(field(record, 30) || 0) !== Number(field(record, 31) || 0)) return [];
    const start = point(record, 10);
    const end = point(record, 11);
    return [{
      start: { x: start.x, y: -start.y },
      segments: [{ type: 'L', end: { x: end.x, y: -end.y } }],
      closed: false,
    }];
  }

  // For planes parallel to XY, DXF's object axes are (+X,+Y) or (-X,+Y).
  if (Number(field(record, 210) || 0) || Number(field(record, 220) || 0)) return [];
  // Spline control points already use world coordinates.
  if (record.type === 'SPLINE') return splinePaths(record);
  const xSign = Math.sign(numeric(field(record, 230) ?? 1));
  if (!xSign) return [];
  const map = p => ({ x: xSign * p.x, y: -p.y });

  if (record.type === 'ELLIPSE') {
    // Both center and major-axis vector are in world coordinates. The
    // extrusion normal determines only the direction of the minor axis.
    const center = point(record, 10);
    const major = point(record, 11);
    const ratio = numeric(field(record, 40));
    if ((!major.x && !major.y) || numeric(field(record, 31) ?? 0) !== 0 || ratio <= 0 || ratio > 1) return [];
    const tau = 2 * Math.PI;
    const theta0 = numeric(field(record, 41) ?? 0);
    const span = numeric(field(record, 42) ?? tau) - theta0;
    if (span === 0 || Math.abs(span) > tau + 1e-10) return [];
    const closed = Math.abs(Math.abs(span) - tau) <= 1e-10;
    const sweep = closed ? tau : (span < 0 ? span + tau : span);
    const mat = { a: major.x, b: -xSign * ratio * major.y, c: -major.y, d: -xSign * ratio * major.x };
    return [arcPath({ x: center.x, y: -center.y }, mat, theta0, theta0 + sweep, closed)];
  }

  if (record.type === 'ARC' || record.type === 'CIRCLE') {
    const center = point(record, 10);
    const radius = numeric(field(record, 40));
    if (radius <= 0) return [];
    const closed = record.type === 'CIRCLE';
    const startDegrees = closed ? 0 : numeric(field(record, 50));
    const endDegrees = closed ? 360 : numeric(field(record, 51));
    if (startDegrees === endDegrees) return [];
    const theta0 = (startDegrees % 360) * Math.PI / 180;
    const sweepDegrees = ((endDegrees - startDegrees) % 360 + 360) % 360 || 360;
    const theta1 = theta0 + sweepDegrees * Math.PI / 180;
    const mat = { a: xSign * radius, b: 0, c: 0, d: -radius };
    return [arcPath(map(center), mat, theta0, theta1, closed)];
  }

  if (record.type !== 'POLYLINE' && record.type !== 'LWPOLYLINE') return [];
  const flags = Number(field(record, 70));
  if (record.type === 'POLYLINE' && (flags & (2 | 4 | 8 | 16 | 64))) return [];
  const vertices = legacyVertices
    ? legacyVertices.map(v => ({ ...point(v, 10), bulge: numeric(field(v, 42) ?? 0) }))
    : lightweightVertices(record);
  if (vertices.length < 2) return [];
  const closed = Boolean(flags & 1);
  const segments = [];
  const edgeCount = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const from = vertices[i];
    const to = vertices[(i + 1) % vertices.length];
    // Some exporters repeat the first vertex as well as setting the closed flag.
    if (from.x !== to.x || from.y !== to.y) segments.push(polylineSegment(from, to, map, xSign));
  }
  if (!segments.length) return [];
  return [{ start: map(vertices[0]), segments, closed }];
}

/** Read ASCII DXF model-space outlines into the same paths as the SVG importer. */
export function parseDxf(text) {
  const paths = [];
  const layers = new Map();
  const skipped = new Map();

  function addEntity(record, vertices) {
    const layer = layers.get((field(record, 8) ?? '0').toUpperCase());
    if (layer?.hidden || Number(field(record, 60)) === 1 || Number(field(record, 67)) === 1) return;
    const geometry = entityPaths(record, vertices);
    if (!geometry.length) {
      skipped.set(record.type, (skipped.get(record.type) || 0) + 1);
      return;
    }
    const color = rgb(record, layer?.color);
    const stroke = { r: ((color >> 16) & 255) / 255, g: ((color >> 8) & 255) / 255, b: (color & 255) / 255, a: 1 };
    for (const path of geometry) {
      paths.push({ ...path, stroke, fill: null, source: record.type, sourceId: '' });
    }
  }

  try {
    if (text.startsWith('AutoCAD Binary DXF')) throw new Error('Please export the drawing as ASCII DXF.');
    let section;
    let polyline;
    let vertices;
    let eof = false;
    for (const record of records(text)) {
      if (polyline) {
        if (record.type === 'VERTEX') {
          vertices.push(record);
          continue;
        }
        if (record.type !== 'SEQEND') throw new Error('Missing POLYLINE sequence end.');
        addEntity(polyline, vertices);
        polyline = null;
      } else if (record.type === 'SECTION') {
        section = field(record, 2);
      } else if (record.type === 'ENDSEC') {
        section = null;
      } else if (record.type === 'EOF') {
        eof = true;
        break;
      } else if (section === 'TABLES' && record.type === 'LAYER') {
        const name = field(record, 2);
        if (name) layers.set(name.toUpperCase(), {
          color: rgb(record), hidden: Number(field(record, 62)) < 0 || Boolean(Number(field(record, 70)) & 1),
        });
      } else if (section === 'ENTITIES') {
        if (record.type === 'POLYLINE') {
          polyline = record;
          vertices = [];
        } else {
          addEntity(record);
        }
      }
    }
    if (!eof || section) throw new Error('Incomplete DXF file.');
  } catch (e) {
    return { paths: [], error: 'Unable to import DXF: ' + e.message };
  }

  const summary = [...skipped].map(([type, count]) => count + ' ' + type).join(', ');
  return {
    format: 'dxf', paths, viewBox: null,
    warning: summary ? 'Skipped DXF entities: ' + summary : null,
    error: paths.length ? null : 'No supported 2D geometry found in the DXF.',
  };
}
