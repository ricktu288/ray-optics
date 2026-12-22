/*
 * Copyright 2024 The Ray Optics Simulation authors and contributors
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

import BaseFilter from '../BaseFilter.js';
import LineObjMixin from '../LineObjMixin.js';
import i18next from 'i18next';
import Simulator from '../../Simulator.js';
import geometry from '../../geometry.js';

/**
 * Liquid mirror (rotating-dish mirror).
 *
 * Tools -> Mirror -> Liquid mirror
 *
 * A dish of liquid spinning at constant angular velocity `omega` settles into a paraboloid,
 * `z = omega^2 r^2 / (2 g)`, whose focal length is `f = g / (2 omega^2)`. This object is the 2D
 * cross-section (a meridional slice through the rotation axis) of such a dish.
 *
 * The user places the two rim points `p1` and `p2` of the dish (the chord `p1 -> p2` is the dish
 * diameter). The depth of the bowl is NOT edited by hand: it is derived from the rotation speed,
 * so changing `rpm` changes the curvature, exactly like the real device.
 * With `p1` on the left and `p2` on the right, the bowl opens upward (screen up).
 *
 * Two reflecting layers are modelled:
 *  - the free surface of the oil (a paraboloid, concave upward), which reflects a small fraction of the
 *    light (default: 2.8 % for 5k silicone oil, which is the Fresnel reflectance of n = 1.40) -> the *ghost image*,
 *    focusing at `f_ghost = g / (2 omega^2)` (a pure mirror);
 *  - a reflective vinyl layer, which reflects most of the light (default: 85 % chrome vinyl) -> the *master image*.
 *  - a reflective vinyl (mylar) layer, which reflects most of the light (default: 85 % chrome vinyl) -> the *master image*.
 *    Its geometry is selected by `vinylMode`:
 *      - `underOil`: the vinyl lies under the oil, `filmDepth` below the vertex of the oil surface, and its shape is a
 *        paraboloid whose curvature is `vinylCurvature` times the curvature of the oil surface (0 = flat sheet,
 *        1 = same curvature as the oil). The light is refracted into the oil (index `n`), reflected by the vinyl,
 *        and refracted back out (real Snell's law ray tracing). In the thin-oil limit the master focal length is
 *        `f_master = f_ghost / (n * kappa - (n - 1))` with `f_ghost = g / (2 omega^2)`: a flat sheet (kappa = 0) gives a
 *        *virtual* focus of magnitude `g / (2 (n - 1) omega^2)`, kappa = (n - 1) / n gives parallel exit rays and
 *        kappa = 4/7 for n = 1.40 gives a real focus at `g / (2 (n - 1) omega^2)`.
 *      - `floating`: the vinyl floats on the oil and follows the paraboloid (a pure mirror, `f = g / (2 omega^2)`),
 *        lying `filmDepth` below the oil surface.
 * The rest of the light is absorbed. Fresnel losses at the refractions are not modelled separately.
 *
 * @class
 * @extends BaseFilter
 * @memberof sceneObjs
 * @property {Point} p1 - The first rim point of the dish.
 * @property {Point} p2 - The second rim point of the dish.
 * @property {number} rpm - The rotation speed of the dish in rounds per minute.
 * @property {number} diameter - The physical diameter of the dish (distance p1-p2) in meters. Sets the scale.
 * @property {number} gravity - The gravitational acceleration in m/s^2.
 * @property {string} liquid - The liquid preset key (see `LiquidMirror.LIQUIDS`).
 * @property {string} vinylMode - `underOil` (vinyl under the oil, light refracts through the oil) or `floating` (vinyl follows the oil surface).
 * @property {number} vinylCurvature - Curvature of the vinyl sheet as a fraction of the curvature of the oil surface (0 = flat, 1 = same as the oil). Used when `vinylMode` is `underOil`.
 * @property {number} filmDepth - Oil depth at the center of the dish above the vinyl (`underOil`), or the depth of the vinyl below the oil surface (`floating`), in meters.
 * @property {number} vinylReflectivity - The reflectivity of the vinyl layer (0 to 1).
 * @property {boolean} vinylBehindOil - If true, the vinyl only receives the light that was not reflected by the oil surface.
 * @property {boolean} filter - Whether it is a dichroic mirror.
 * @property {boolean} invert - If true, the ray with wavelength outside the bandwidth is reflected. If false, the ray with wavelength inside the bandwidth is reflected.
 * @property {number} wavelength - The target wavelength if dichroic is enabled. The unit is nm.
 * @property {number} bandwidth - The bandwidth if dichroic is enabled. The unit is nm.
 */
class LiquidMirror extends LineObjMixin(BaseFilter) {
  static type = 'LiquidMirror';
  static isOptical = true;

  /**
   * The available liquids. Add new entries here to extend the mirror in the future.
   * `reflectivity` is the fraction of the incident intensity reflected by the free surface of the liquid, and `n` its refractive index.
   */
  static LIQUIDS = {
    siliconeOil5k: { name: 'Silicone oil (5k cSt)', reflectivity: 0.028, n: 1.40 },
  };

  static DEFAULT_LIQUID = 'siliconeOil5k';

  static serializableDefaults = {
    p1: null,
    p2: null,
    rpm: 30,
    diameter: 1,
    gravity: 9.81,
    liquid: 'siliconeOil5k',
    vinylMode: 'underOil',
    vinylCurvature: 4 / 7,
    filmDepth: 0.003,
    vinylReflectivity: 0.85,
    vinylBehindOil: false,
    filter: false,
    invert: false,
    wavelength: Simulator.GREEN_WAVELENGTH,
    bandwidth: 10
  };

  static getDescription(objData, scene, detailed = false) {
    return i18next.t('main:meta.parentheses', { main: i18next.t('main:tools.categories.mirror'), sub: i18next.t('main:tools.LiquidMirror.title') });
  }

  static getPropertySchema(objData, scene) {
    const liquidOptions = {};
    for (const key in LiquidMirror.LIQUIDS) {
      liquidOptions[key] = LiquidMirror.LIQUIDS[key].name;
    }
    return [
      ...super.getPropertySchema(objData, scene),
      { key: 'rpm', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.rpm') },
      { key: 'diameter', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.diameter') + ' (m)' },
      { key: 'gravity', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.gravity') + ' (m/s\u00B2)' },
      { key: 'liquid', type: 'dropdown', label: i18next.t('simulator:sceneObjs.LiquidMirror.liquid'), options: liquidOptions },
      { key: 'vinylMode', type: 'dropdown', label: i18next.t('simulator:sceneObjs.LiquidMirror.vinylMode'), options: {
        underOil: i18next.t('simulator:sceneObjs.LiquidMirror.vinylModes.underOil'),
        floating: i18next.t('simulator:sceneObjs.LiquidMirror.vinylModes.floating'),
      } },
      { key: 'vinylCurvature', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.vinylCurvature') },
      { key: 'filmDepth', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.filmDepth') + ' (m)' },
      { key: 'vinylReflectivity', type: 'number', label: i18next.t('simulator:sceneObjs.LiquidMirror.vinylReflectivity') },
      { key: 'vinylBehindOil', type: 'boolean', label: i18next.t('simulator:sceneObjs.LiquidMirror.vinylBehindOil') },
    ];
  }

  // ---------------------------------------------------------------------------------------------
  // Physics / geometry
  // ---------------------------------------------------------------------------------------------

  /** @returns {number} The reflectivity of the free surface of the selected liquid. */
  getOilReflectivity() {
    const liquid = LiquidMirror.LIQUIDS[this.liquid] || LiquidMirror.LIQUIDS[LiquidMirror.DEFAULT_LIQUID];
    return liquid.reflectivity;
  }

  /** @returns {number} The refractive index of the selected liquid. */
  getOilIndex() {
    const liquid = LiquidMirror.LIQUIDS[this.liquid] || LiquidMirror.LIQUIDS[LiquidMirror.DEFAULT_LIQUID];
    return liquid.n;
  }

  /**
   * Physical focal length (in meters) of the oil's free surface acting as a mirror (the ghost): f = g / (2 omega^2).
   * @returns {number} The focal length in meters, or Infinity if the dish is not rotating.
   */
  getGhostFocalLengthMeters() {
    return this.getFocalLengthMeters();
  }

  /**
   * Focal length (in meters) of a pure mirror on the rotating paraboloid: f = g / (2 omega^2).
   * @returns {number} The focal length in meters, or Infinity if the dish is not rotating.
   */
  getFocalLengthMeters() {
    const omega = this.rpm * 2 * Math.PI / 60;
    if (!(omega > 0) || !(this.gravity > 0)) return Infinity;
    return this.gravity / (2 * omega * omega);
  }

  /**
   * Build the local frame of the dish. The local origin is the vertex (lowest point of the liquid),
   * the local x axis `e1` is along p1 -> p2, and the local y axis `e2` points "up" out of the bowl.
   * In this frame the oil surface is `y = a x^2` and the vinyl surface is `y = a x^2 - depth`.
   * All lengths are in scene units.
   * @returns {Object|null} The frame, or null if the dish is degenerate.
   */
  getFrame() {
    if (!this.p1 || !this.p2) return null;
    const dx = this.p2.x - this.p1.x;
    const dy = this.p2.y - this.p1.y;
    const D = Math.sqrt(dx * dx + dy * dy);
    if (!(D > 0)) return null;
    const e1 = [dx / D, dy / D];
    const e2 = [e1[1], -e1[0]];
    const x0 = D / 2;
    const diameter = this.diameter > 0 ? this.diameter : 1;
    const pxPerM = D / diameter; // scene units per meter
    const fMeters = this.getFocalLengthMeters();
    const f = fMeters * pxPerM;
    const a = isFinite(f) ? 1 / (4 * f) : 0;
    const sag = a * x0 * x0;
    const mid = { x: (this.p1.x + this.p2.x) / 2, y: (this.p1.y + this.p2.y) / 2 };
    const vertex = { x: mid.x - e2[0] * sag, y: mid.y - e2[1] * sag };
    const depth = Math.max(0, this.filmDepth || 0) * pxPerM;
    return { e1, e2, x0, a, f, sag, vertex, mid, depth, pxPerM, D };
  }

  /** Local -> global point. */
  frameToGlobal(frame, x, y) {
    return geometry.point(
      frame.vertex.x + x * frame.e1[0] + y * frame.e2[0],
      frame.vertex.y + x * frame.e1[1] + y * frame.e2[1]
    );
  }

  /** Global point -> local point. */
  frameToLocal(frame, p) {
    const dx = p.x - frame.vertex.x;
    const dy = p.y - frame.vertex.y;
    return { x: dx * frame.e1[0] + dy * frame.e1[1], y: dx * frame.e2[0] + dy * frame.e2[1] };
  }

  /**
   * Smallest t > tMin where the local ray (px,py)+t(vx,vy) meets `y = a x^2 + c` within the dish (|x| <= x0).
   * `a` defaults to the curvature of the oil surface.
   * @returns {number|null}
   */
  intersectLocal(frame, px, py, vx, vy, c, tMin, aCoef) {
    const a = aCoef === undefined ? frame.a : aCoef;
    const A = a * vx * vx;
    const B = 2 * a * px * vx - vy;
    const C = a * px * px + c - py;
    const candidates = [];
    if (Math.abs(A) < 1e-14) {
      if (Math.abs(B) > 1e-14) candidates.push(-C / B);
    } else {
      const disc = B * B - 4 * A * C;
      if (disc < 0) return null;
      const s = Math.sqrt(disc);
      const t1 = (B > 0) ? (-B - s) / (2 * A) : (-B + s) / (2 * A);
      candidates.push(t1);
      if (Math.abs(t1) > 1e-300) candidates.push(C / (A * t1));
    }
    let best = null;
    for (const t of candidates) {
      if (!(t > tMin)) continue;
      if (Math.abs(px + t * vx) > frame.x0 + 1e-9) continue;
      if (best === null || t < best) best = t;
    }
    return best;
  }

  /** Reflect a local direction (vx,vy) on the parabola at local abscissa x. */
  reflectLocal(frame, x, vx, vy, aCoef) {
    const nx = -2 * (aCoef === undefined ? frame.a : aCoef) * x;
    const ny = 1;
    const nl = Math.sqrt(nx * nx + ny * ny);
    const unx = nx / nl;
    const uny = ny / nl;
    const dot = vx * unx + vy * uny;
    return { x: vx - 2 * dot * unx, y: vy - 2 * dot * uny };
  }

  /**
   * Vector form of Snell's law. `N` is the unit normal pointing against the incident direction `v`.
   * @returns {{x:number,y:number}|null} The refracted unit direction, or null for total internal reflection.
   */
  refractLocal(vx, vy, nx, ny, eta) {
    const cosi = -(vx * nx + vy * ny);
    const k = 1 - eta * eta * (1 - cosi * cosi);
    if (k < 0) return null;
    const c = eta * cosi - Math.sqrt(k);
    return { x: eta * vx + c * nx, y: eta * vy + c * ny };
  }

  /** Unit normal of the oil surface at local abscissa x, pointing up out of the liquid. */
  surfaceNormalUp(frame, x) {
    const nx = -2 * frame.a * x;
    const nl = Math.sqrt(nx * nx + 1);
    return { x: nx / nl, y: 1 / nl };
  }

  /**
   * Trace the master (vinyl) path of a ray that is incident on the oil surface at local point (px, py) with local
   * unit direction (vx, vy).
   * @returns {{x:number,y:number,dx:number,dy:number}|null} The point where the master ray leaves the oil surface (local)
   * and its local unit direction, or null if the ray is lost (dish wall, total internal reflection, upward incidence).
   */
  traceMaster(frame, px, py, vx, vy, tMin) {
    if (this.vinylMode === 'floating') {
      // The vinyl floats on the oil and follows the paraboloid, `depth` below the surface: a pure mirror.
      const tv = this.intersectLocal(frame, px, py, vx, vy, -frame.depth, tMin);
      if (tv === null) return null;
      const xv = px + tv * vx;
      const yv = py + tv * vy;
      const r = this.reflectLocal(frame, xv, vx, vy);
      const te = this.intersectLocal(frame, xv, yv, r.x, r.y, 0, tMin);
      if (te === null) return null;
      return { x: xv + te * r.x, y: yv + te * r.y, dx: r.x, dy: r.y };
    }

    // underOil: refract into the oil, reflect on the vinyl y = kappa a x^2 - depth, refract back out.
    const n = this.getOilIndex();
    const av = frame.a * Math.min(1, Math.max(0, this.vinylCurvature));
    const nu = this.surfaceNormalUp(frame, px);
    if (vx * nu.x + vy * nu.y >= 0) return null; // coming from below the surface
    const t = this.refractLocal(vx, vy, nu.x, nu.y, 1 / n);
    if (!t) return null;
    const sv = this.intersectLocal(frame, px, py, t.x, t.y, -frame.depth, tMin, av);
    if (sv === null) return null; // hits the dish wall
    const xv = px + sv * t.x;
    const yv = py + sv * t.y;
    const r = this.reflectLocal(frame, xv, t.x, t.y, av);
    const te = this.intersectLocal(frame, xv, yv, r.x, r.y, 0, tMin);
    if (te === null) return null;
    const ex = xv + te * r.x;
    const ey = yv + te * r.y;
    const nuE = this.surfaceNormalUp(frame, ex);
    const out = this.refractLocal(r.x, r.y, -nuE.x, -nuE.y, n);
    if (!out) return null; // total internal reflection: treated as lost
    return { x: ex, y: ey, dx: out.x, dy: out.y };
  }

  /**
   * Paraxial focus of the master image, in meters measured along the axis from the vertex (positive = above the
   * dish, a real focus; negative = below the dish, a virtual focus). Null if there is none (flat dish).
   */
  getMasterFocusMeters(frame) {
    frame = frame || this.getFrame();
    if (!frame || !(frame.a > 0)) return null;
    const x = frame.x0 * 0.02;
    const res = this.traceMaster(frame, x, frame.a * x * x, 0, -1, 1e-9);
    if (!res || Math.abs(res.dx) < 1e-12) return null;
    const sAxis = -res.x / res.dx;
    return (res.y + sAxis * res.dy) / frame.pxPerM;
  }

  // ---------------------------------------------------------------------------------------------
  // Ray interaction
  // ---------------------------------------------------------------------------------------------

  checkRayIntersects(ray) {
    if (!this.checkRayIntersectFilter(ray)) return null;
    const frame = this.getFrame();
    if (!frame) return null;

    const p1l = this.frameToLocal(frame, ray.p1);
    const p2l = this.frameToLocal(frame, ray.p2);
    const dx = p2l.x - p1l.x;
    const dy = p2l.y - p1l.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (!(d > 0)) return null;
    const t = this.intersectLocal(frame, p1l.x, p1l.y, dx / d, dy / d, 0, Simulator.MIN_RAY_SEGMENT_LENGTH * this.scene.lengthScale);
    if (t === null) return null;
    const x = p1l.x + t * dx / d;
    const y = p1l.y + t * dy / d;
    return this.frameToGlobal(frame, x, y);
  }

  onRayIncident(ray, rayIndex, incidentPoint) {
    const frame = this.getFrame();
    const threshold = this.scene.colorMode != 'default' ? 1e-6 : 0.01;
    const tMin = Simulator.MIN_RAY_SEGMENT_LENGTH * this.scene.lengthScale;

    // Incident direction (local).
    const ip = this.frameToLocal(frame, incidentPoint);
    const sp = this.frameToLocal(frame, ray.p1);
    let vx = ip.x - sp.x;
    let vy = ip.y - sp.y;
    const vl = Math.sqrt(vx * vx + vy * vy);
    vx /= vl;
    vy /= vl;

    const oilR = this.getOilReflectivity();
    const vinylR = Math.min(1, Math.max(0, this.vinylReflectivity)) * (this.vinylBehindOil ? (1 - oilR) : 1);
    const incS = ray.brightness_s;
    const incP = ray.brightness_p;

    // Master ray: through the oil, off the vinyl, and back out.
    let ray2 = null;
    const m = this.traceMaster(frame, ip.x, ip.y, vx, vy, tMin);
    if (m) {
      const exitPoint = this.frameToGlobal(frame, m.x, m.y);
      const dirG = [m.dx * frame.e1[0] + m.dy * frame.e2[0], m.dx * frame.e1[1] + m.dy * frame.e2[1]];
      ray2 = geometry.line(exitPoint, geometry.point(exitPoint.x + dirG[0], exitPoint.y + dirG[1]));
      ray2.brightness_s = vinylR * incS;
      ray2.brightness_p = vinylR * incP;
      ray2.wavelength = ray.wavelength;
    }

    // Ghost ray: reflection from the oil surface itself (modifies the incoming ray in place).
    const r1 = this.reflectLocal(frame, ip.x, vx, vy);
    const dir1 = [r1.x * frame.e1[0] + r1.y * frame.e2[0], r1.x * frame.e1[1] + r1.y * frame.e2[1]];
    ray.p1 = incidentPoint;
    ray.p2 = geometry.point(incidentPoint.x + dir1[0], incidentPoint.y + dir1[1]);
    ray.brightness_s = oilR * incS;
    ray.brightness_p = oilR * incP;

    const ghostB = ray.brightness_s + ray.brightness_p;
    const masterB = ray2 ? ray2.brightness_s + ray2.brightness_p : 0;
    const totalIn = incS + incP;

    if (ray2 && masterB > threshold) {
      if (ghostB > threshold) {
        return { newRays: [ray2] };
      }
      // The ghost is too dim to keep; turn the incoming ray into the master ray.
      ray.p1 = ray2.p1;
      ray.p2 = ray2.p2;
      ray.brightness_s = ray2.brightness_s;
      ray.brightness_p = ray2.brightness_p;
      return { truncation: ghostB };
    } else if (ghostB > threshold) {
      return { truncation: masterB };
    } else {
      return { isAbsorbed: true, truncation: Math.min(totalIn, ghostB + masterB) };
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Drawing and mouse
  // ---------------------------------------------------------------------------------------------

  populateObjBar(objBar) {
    objBar.setTitle(i18next.t('main:meta.parentheses', { main: i18next.t('main:tools.categories.mirror'), sub: i18next.t('main:tools.LiquidMirror.title') }));

    objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.rpm'), 0, 120, 0.1, this.rpm, function (obj, value) {
      obj.rpm = Math.max(0, value);
    }, i18next.t('simulator:sceneObjs.LiquidMirror.rpmInfo'));

    const liquidOptions = {};
    for (const key in LiquidMirror.LIQUIDS) {
      liquidOptions[key] = LiquidMirror.LIQUIDS[key].name;
    }
    objBar.createDropdown(i18next.t('simulator:sceneObjs.LiquidMirror.liquid'), this.liquid, liquidOptions, function (obj, value) {
      obj.liquid = value;
    }, null, true);

    objBar.createDropdown(i18next.t('simulator:sceneObjs.LiquidMirror.vinylMode'), this.vinylMode, {
      underOil: i18next.t('simulator:sceneObjs.LiquidMirror.vinylModes.underOil'),
      floating: i18next.t('simulator:sceneObjs.LiquidMirror.vinylModes.floating'),
    }, function (obj, value) {
      obj.vinylMode = value;
    }, i18next.t('simulator:sceneObjs.LiquidMirror.vinylModeInfo'), true);

    if (this.vinylMode !== 'floating') {
      objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.vinylCurvature'), 0, 1, 0.005, this.vinylCurvature, function (obj, value) {
        obj.vinylCurvature = Math.min(1, Math.max(0, value));
      }, i18next.t('simulator:sceneObjs.LiquidMirror.vinylCurvatureInfo'));
    }

    const fm = this.getGhostFocalLengthMeters();
    const mf = this.getMasterFocusMeters();
    const omega = this.rpm * 2 * Math.PI / 60;
    const fmt = (v) => (v === null || !isFinite(v)) ? '\u221E' : (Math.abs(v) < 1e5 ? v.toFixed(3) : '\u221E');
    objBar.createNote(i18next.t('simulator:sceneObjs.LiquidMirror.readout', {
      omega: omega.toFixed(3),
      ghostF: fmt(fm),
      masterF: mf === null ? '\u221E' : (mf >= 0 ? fmt(mf) + ' ' + i18next.t('simulator:sceneObjs.LiquidMirror.real') : fmt(mf) + ' ' + i18next.t('simulator:sceneObjs.LiquidMirror.virtual')),
      ghost: (this.getOilReflectivity() * 100).toFixed(1),
      master: (this.vinylReflectivity * 100).toFixed(1)
    }));

    if (objBar.showAdvanced(!this.arePropertiesDefault(['diameter', 'gravity', 'filmDepth', 'vinylReflectivity', 'vinylBehindOil']))) {
      objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.diameter') + ' (m)', 0.01, 10, 0.01, this.diameter, function (obj, value) {
        if (value > 0) obj.diameter = value;
      }, i18next.t('simulator:sceneObjs.LiquidMirror.diameterInfo'));
      objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.gravity') + ' (m/s\u00B2)', 0.1, 30, 0.01, this.gravity, function (obj, value) {
        if (value > 0) obj.gravity = value;
      });
      objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.filmDepth') + ' (m)', 0, 0.05, 0.0005, this.filmDepth, function (obj, value) {
        obj.filmDepth = Math.max(0, value);
      }, i18next.t('simulator:sceneObjs.LiquidMirror.filmDepthInfo'));
      objBar.createNumber(i18next.t('simulator:sceneObjs.LiquidMirror.vinylReflectivity'), 0, 1, 0.01, this.vinylReflectivity, function (obj, value) {
        obj.vinylReflectivity = Math.min(1, Math.max(0, value));
      });
      objBar.createBoolean(i18next.t('simulator:sceneObjs.LiquidMirror.vinylBehindOil'), this.vinylBehindOil, function (obj, value) {
        obj.vinylBehindOil = value;
      }, i18next.t('simulator:sceneObjs.LiquidMirror.vinylBehindOilInfo'));
    }

    super.populateObjBar(objBar);
  }

  /** Sample the surface `y = a x^2 + c` as global points. */
  sampleCurve(frame, c, n, aCoef) {
    const a = aCoef === undefined ? frame.a : aCoef;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = -frame.x0 + (2 * frame.x0 * i) / n;
      pts.push(this.frameToGlobal(frame, x, a * x * x + c));
    }
    return pts;
  }

  draw(canvasRenderer, isAboveLight, isHovered) {
    const ctx = canvasRenderer.ctx;
    const ls = canvasRenderer.lengthScale;
    const frame = this.getFrame();

    if (!frame) {
      ctx.fillStyle = 'rgb(255,0,0)';
      if (this.p1) ctx.fillRect(this.p1.x - 1.5 * ls, this.p1.y - 1.5 * ls, 3 * ls, 3 * ls);
      return;
    }

    const n = 200;
    const oilPts = this.sampleCurve(frame, 0, n);
    const mirrorWidth = this.scene.theme.mirror.width * ls;
    const av = this.vinylMode === 'floating' ? frame.a : frame.a * Math.min(1, Math.max(0, this.vinylCurvature));
    const vinylPts = this.sampleCurve(frame, -frame.depth, n, av);

    // Oil body (translucent amber) between the free surface and the vinyl.
    ctx.fillStyle = 'rgba(218,165,32,0.12)';
    ctx.beginPath();
    ctx.moveTo(oilPts[0].x, oilPts[0].y);
    for (let i = 1; i < oilPts.length; i++) ctx.lineTo(oilPts[i].x, oilPts[i].y);
    for (let i = vinylPts.length - 1; i >= 0; i--) ctx.lineTo(vinylPts[i].x, vinylPts[i].y);
    ctx.closePath();
    ctx.fill();

    // Dish walls at the rim, from the oil surface down to the vinyl.
    ctx.strokeStyle = isHovered ? this.scene.highlightColorCss : 'rgba(120,120,120,1)';
    ctx.lineWidth = mirrorWidth;
    ctx.beginPath();
    for (const x of [-frame.x0, frame.x0]) {
      const top = this.frameToGlobal(frame, x, frame.a * x * x);
      const bottom = this.frameToGlobal(frame, x, av * x * x - frame.depth);
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bottom.x, bottom.y);
    }
    ctx.stroke();

    // Vinyl (master) surface: chrome.
    ctx.strokeStyle = isHovered ? this.scene.highlightColorCss : canvasRenderer.rgbaToCssColor(this.scene.theme.mirror.color);
    ctx.lineWidth = mirrorWidth;
    ctx.beginPath();
    ctx.moveTo(vinylPts[0].x, vinylPts[0].y);
    for (let i = 1; i < vinylPts.length; i++) ctx.lineTo(vinylPts[i].x, vinylPts[i].y);
    ctx.stroke();

    // Oil (ghost) surface: amber.
    ctx.strokeStyle = isHovered ? this.scene.highlightColorCss : 'rgba(218,165,32,0.9)';
    ctx.lineWidth = mirrorWidth;
    ctx.beginPath();
    ctx.moveTo(oilPts[0].x, oilPts[0].y);
    for (let i = 1; i < oilPts.length; i++) ctx.lineTo(oilPts[i].x, oilPts[i].y);
    ctx.stroke();

    // Focus points (magenta, as on the Parabolic mirror): filled square = ghost focus (oil surface),
    // hollow square = master focus (vinyl; below the dish when it is virtual).
    ctx.fillStyle = 'rgb(255,0,255)';
    ctx.strokeStyle = 'rgb(255,0,255)';
    ctx.lineWidth = 1 * ls;
    if (isFinite(frame.f)) {
      const focus = this.frameToGlobal(frame, 0, frame.f);
      ctx.fillRect(focus.x - 1.5 * ls, focus.y - 1.5 * ls, 3 * ls, 3 * ls);
    }
    const mf = this.getMasterFocusMeters(frame);
    if (mf !== null && Math.abs(mf * frame.pxPerM) < 20 * frame.D) {
      const mp = this.frameToGlobal(frame, 0, mf * frame.pxPerM);
      ctx.strokeRect(mp.x - 2 * ls, mp.y - 2 * ls, 4 * ls, 4 * ls);
    }

    if (isHovered) {
      // Vertex (magenta) and rim points (red).
      ctx.fillStyle = 'rgb(255,0,255)';
      ctx.fillRect(frame.vertex.x - 1.5 * ls, frame.vertex.y - 1.5 * ls, 3 * ls, 3 * ls);
      ctx.fillStyle = 'rgb(255,0,0)';
      ctx.fillRect(this.p1.x - 1.5 * ls, this.p1.y - 1.5 * ls, 3 * ls, 3 * ls);
      ctx.fillRect(this.p2.x - 1.5 * ls, this.p2.y - 1.5 * ls, 3 * ls, 3 * ls);
    }
  }

  checkMouseOver(mouse) {
    const frame = this.getFrame();
    if (!frame) return super.checkMouseOver(mouse);

    let dragContext = {};
    if (mouse.isOnPoint(this.p1) && geometry.distanceSquared(mouse.pos, this.p1) <= geometry.distanceSquared(mouse.pos, this.p2)) {
      dragContext.part = 1;
      dragContext.targetPoint = geometry.point(this.p1.x, this.p1.y);
      return dragContext;
    }
    if (mouse.isOnPoint(this.p2)) {
      dragContext.part = 2;
      dragContext.targetPoint = geometry.point(this.p2.x, this.p2.y);
      return dragContext;
    }
    const pts = this.sampleCurve(frame, 0, 60);
    for (let i = 0; i < pts.length - 1; i++) {
      if (mouse.isOnSegment(geometry.line(pts[i], pts[i + 1]))) {
        const mousePos = mouse.getPosSnappedToGrid();
        dragContext.part = 0;
        dragContext.mousePos0 = mousePos;
        dragContext.mousePos1 = mousePos;
        dragContext.snapContext = {};
        return dragContext;
      }
    }
  }
};

export default LiquidMirror;
