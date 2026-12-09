import type {
  BuildCategory,
  FurnitureBlueprint,
  JointType,
  MaterialType,
  Part,
  PartShape,
  ValidationIssue,
  ValidationResult,
} from "@/types/furniture";

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

type Vec3Tuple = [number, number, number];

interface ConvexHullWorld {
  vertices: Vec3Tuple[];
  faceNormals: Vec3Tuple[];
  edgeDirs: Vec3Tuple[];
  isAxisAlignedBox: boolean;
}

/**
 * Rotates a local vector by Three.js Euler 'XYZ' order (intrinsic X -> Y -> Z,
 * equivalent to extrinsic R_x * R_y * R_z * v).
 */
function rotateEulerXYZ(
  vx: number,
  vy: number,
  vz: number,
  rx: number,
  ry: number,
  rz: number
): Vec3Tuple {
  // Apply Z rotation
  const cz = Math.cos(rz);
  const sz = Math.sin(rz);
  const x1 = vx * cz - vy * sz;
  const y1 = vx * sz + vy * cz;
  const z1 = vz;

  // Apply Y rotation
  const cy = Math.cos(ry);
  const sy = Math.sin(ry);
  const x2 = x1 * cy + z1 * sy;
  const y2 = y1;
  const z2 = -x1 * sy + z1 * cy;

  // Apply X rotation
  const cx = Math.cos(rx);
  const sx = Math.sin(rx);
  const x3 = x2;
  const y3 = y2 * cx - z2 * sx;
  const z3 = y2 * sx + z2 * cx;

  return [x3, y3, z3];
}

function normalizeVec(v: Vec3Tuple): Vec3Tuple | null {
  const lenSq = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  if (lenSq < 1e-10) return null;
  const inv = 1 / Math.sqrt(lenSq);
  return [v[0] * inv, v[1] * inv, v[2] * inv];
}

function crossVec(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dotVec(a: Vec3Tuple, b: Vec3Tuple): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function isRightAngleMultiple(rad: number): boolean {
  const quarterTurns = rad / (Math.PI / 2);
  return Math.abs(quarterTurns - Math.round(quarterTurns)) < 1e-3;
}

function getLocalHullSpec(part: Part): {
  vertices: Vec3Tuple[];
  faceNormals: Vec3Tuple[];
  edgeDirs: Vec3Tuple[];
  shape: PartShape;
} {
  const hx = part.lengthMm / 2;
  const hy = part.thicknessMm / 2;
  const hz = part.widthMm / 2;
  const shape: PartShape = part.shape ?? "box";

  if (shape === "gable") {
    // Isosceles triangular prism in local XZ, extruded along Y ([-hy..+hy])
    // Base at z = +hz, apex at z = -hz (maps to bottom Y = -hz, top Y = +hz under rot=[pi/2,0,0])
    const vertices: Vec3Tuple[] = [
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [0, -hy, -hz],
      [-hx, hy, hz],
      [hx, hy, hz],
      [0, hy, -hz],
    ];
    const nRight = normalizeVec([2 * hz, 0, -hx]) ?? [1, 0, 0];
    const nLeft = normalizeVec([-2 * hz, 0, -hx]) ?? [-1, 0, 0];
    const eRight = normalizeVec([-hx, 0, -2 * hz]) ?? [0, 0, -1];
    const eLeft = normalizeVec([-hx, 0, 2 * hz]) ?? [0, 0, 1];
    return {
      shape,
      vertices,
      faceNormals: [[0, 1, 0], [0, 0, 1], nRight, nLeft],
      edgeDirs: [[1, 0, 0], [0, 1, 0], eRight, eLeft],
    };
  }

  if (shape === "wedge") {
    // Right-triangular prism in local XZ, extruded along Y ([-hy..+hy])
    // Base at z = +hz, vertical leg at x = -hx, hypotenuse from (+hx, +hz) to (-hx, -hz)
    const vertices: Vec3Tuple[] = [
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [-hx, -hy, -hz],
      [-hx, hy, hz],
      [hx, hy, hz],
      [-hx, hy, -hz],
    ];
    const nHyp = normalizeVec([hz, 0, -hx]) ?? [1, 0, -1];
    const eHyp = normalizeVec([-hx, 0, -hz]) ?? [-1, 0, -1];
    return {
      shape,
      vertices,
      faceNormals: [[0, 1, 0], [0, 0, 1], [-1, 0, 0], nHyp],
      edgeDirs: [[1, 0, 0], [0, 1, 0], [0, 0, 1], eHyp],
    };
  }

  // box, i_beam, cylinder bounding hull
  const vertices: Vec3Tuple[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        vertices.push([sx * hx, sy * hy, sz * hz]);
      }
    }
  }
  return {
    shape,
    vertices,
    faceNormals: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
    edgeDirs: [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ],
  };
}

export function getPartConvexHull(part: Part): ConvexHullWorld {
  const spec = getLocalHullSpec(part);
  const [rx, ry, rz] = part.rotation;
  const [px, py, pz] = part.position;

  const vertices: Vec3Tuple[] = spec.vertices.map(([vx, vy, vz]) => {
    const [rvx, rvy, rvz] = rotateEulerXYZ(vx, vy, vz, rx, ry, rz);
    return [px + rvx, py + rvy, pz + rvz];
  });

  const faceNormals: Vec3Tuple[] = [];
  for (const fn of spec.faceNormals) {
    const r = normalizeVec(rotateEulerXYZ(fn[0], fn[1], fn[2], rx, ry, rz));
    if (r) faceNormals.push(r);
  }

  const edgeDirs: Vec3Tuple[] = [];
  for (const ed of spec.edgeDirs) {
    const r = normalizeVec(rotateEulerXYZ(ed[0], ed[1], ed[2], rx, ry, rz));
    if (r) edgeDirs.push(r);
  }

  const isAxisAlignedBox =
    (spec.shape === "box" || spec.shape === "i_beam" || spec.shape === "cylinder") &&
    isRightAngleMultiple(rx) &&
    isRightAngleMultiple(ry) &&
    isRightAngleMultiple(rz);

  return { vertices, faceNormals, edgeDirs, isAxisAlignedBox };
}

/**
 * Computes world-space Axis-Aligned Bounding Box in millimeters for a Part.
 * Local board dimensions: X = lengthMm, Y = thicknessMm, Z = widthMm.
 */
export function computePartAABB(part: Part): AABB {
  const hull = getPartConvexHull(part);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const [wx, wy, wz] of hull.vertices) {
    if (wx < minX) minX = wx;
    if (wx > maxX) maxX = wx;
    if (wy < minY) minY = wy;
    if (wy > maxY) maxY = wy;
    if (wz < minZ) minZ = wz;
    if (wz > maxZ) maxZ = wz;
  }

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    sizeX: maxX - minX,
    sizeY: maxY - minY,
    sizeZ: maxZ - minZ,
  };
}

function projectHull(hull: ConvexHullWorld, axis: Vec3Tuple): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const v of hull.vertices) {
    const p = dotVec(v, axis);
    if (p < min) min = p;
    if (p > max) max = p;
  }
  return [min, max];
}

function analyzePartsSAT(
  hullA: ConvexHullWorld,
  hullB: ConvexHullWorld
): { separated: boolean; gap: number; minPenetration: number } {
  const axes: Vec3Tuple[] = [...hullA.faceNormals, ...hullB.faceNormals];

  for (const ea of hullA.edgeDirs) {
    for (const eb of hullB.edgeDirs) {
      const c = normalizeVec(crossVec(ea, eb));
      if (c) axes.push(c);
    }
  }

  let maxGap = -Infinity;
  let minPenetration = Infinity;

  for (const axis of axes) {
    const [minA, maxA] = projectHull(hullA, axis);
    const [minB, maxB] = projectHull(hullB, axis);
    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) {
      const gap = -overlap;
      if (gap > maxGap) maxGap = gap;
    } else if (overlap < minPenetration) {
      minPenetration = overlap;
    }
  }

  if (maxGap >= 0) {
    return { separated: true, gap: maxGap, minPenetration: 0 };
  }
  return {
    separated: false,
    gap: 0,
    minPenetration: Number.isFinite(minPenetration) ? minPenetration : 0,
  };
}

function axisOverlap(aMin: number, aMax: number, bMin: number, bMax: number): number {
  return Math.min(aMax, bMax) - Math.max(aMin, bMin);
}

function axisGap(aMin: number, aMax: number, bMin: number, bMax: number): number {
  return Math.max(0, Math.max(aMin, bMin) - Math.min(aMax, bMax));
}

function boxesInContact(a: AABB, b: AABB, gapTolerance = 2.5, minFaceOverlap = 0.5): boolean {
  const ox = axisOverlap(a.minX, a.maxX, b.minX, b.maxX);
  const oy = axisOverlap(a.minY, a.maxY, b.minY, b.maxY);
  const oz = axisOverlap(a.minZ, a.maxZ, b.minZ, b.maxZ);

  const gx = axisGap(a.minX, a.maxX, b.minX, b.maxX);
  const gy = axisGap(a.minY, a.maxY, b.minY, b.maxY);
  const gz = axisGap(a.minZ, a.maxZ, b.minZ, b.maxZ);

  const xTouch = gx <= gapTolerance && oy >= minFaceOverlap && oz >= minFaceOverlap;
  const yTouch = gy <= gapTolerance && ox >= minFaceOverlap && oz >= minFaceOverlap;
  const zTouch = gz <= gapTolerance && ox >= minFaceOverlap && oy >= minFaceOverlap;

  // Also count slight interpenetration (e.g. dado joints)
  const overlapAll = ox > -0.5 && oy > -0.5 && oz > -0.5;

  return xTouch || yTouch || zTouch || overlapAll;
}

function maxBoxGap(a: AABB, b: AABB): number {
  return Math.max(
    axisGap(a.minX, a.maxX, b.minX, b.maxX),
    axisGap(a.minY, a.maxY, b.minY, b.maxY),
    axisGap(a.minZ, a.maxZ, b.minZ, b.maxZ)
  );
}

function pairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}::${idB}` : `${idB}::${idA}`;
}

function mergeIntervals(intervals: Array<[number, number]>): Array<[number, number]> {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [[sorted[0][0], sorted[0][1]]];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const cur = sorted[i];
    if (cur[0] <= prev[1] + 2) {
      prev[1] = Math.max(prev[1], cur[1]);
    } else {
      merged.push([cur[0], cur[1]]);
    }
  }
  return merged;
}

function inferCategory(blueprint: FurnitureBlueprint): BuildCategory {
  if (blueprint.metadata.category) return blueprint.metadata.category;
  const types = new Set<MaterialType>(blueprint.materials.map((m) => m.type));
  if (types.has("paper_sheet")) return "paper_craft";
  if (types.has("steel_section")) return "steel_structure";
  const maxDim = Math.max(
    blueprint.metadata.overallWidthMm,
    blueprint.metadata.overallDepthMm,
    blueprint.metadata.overallHeightMm
  );
  if (types.has("concrete") || types.has("masonry") || types.has("glass") || maxDim >= 3500) {
    return "building";
  }
  return "furniture";
}

interface ScaleTolerances {
  collTol: number;
  floorPenetrationTol: number;
  floorGroundTol: number;
  contactGapTol: number;
  connectedGapTol: number;
}

function getTolerancesForCategory(category: BuildCategory): ScaleTolerances {
  if (category === "paper_craft") {
    return {
      collTol: 0.35,
      floorPenetrationTol: 1.0,
      floorGroundTol: 2.5,
      contactGapTol: 2.5,
      connectedGapTol: 6.0,
    };
  }
  if (category === "building" || category === "steel_structure") {
    return {
      collTol: 1.5,
      floorPenetrationTol: 3.0,
      floorGroundTol: 5.0,
      contactGapTol: 6.0,
      connectedGapTol: 20.0,
    };
  }
  return {
    collTol: 1.0,
    floorPenetrationTol: 1.5,
    floorGroundTol: 2.5,
    contactGapTol: 2.5,
    connectedGapTol: 6.0,
  };
}

function isSteeplyTilted(part: Part): boolean {
  const [rx, , rz] = part.rotation;
  const tiltX = Math.abs(Math.sin(rx)) > 0.18 && Math.abs(Math.cos(rx)) > 0.18;
  const tiltZ = Math.abs(Math.sin(rz)) > 0.18 && Math.abs(Math.cos(rz)) > 0.18;
  return tiltX || tiltZ;
}

/**
 * Validates structural integrity, floor grounding, 3D SAT collisions,
 * and material-calibrated unsupported horizontal spans for any parametric blueprint.
 */
export function validateBlueprint(blueprint: FurnitureBlueprint): ValidationResult {
  const issues: ValidationIssue[] = [];
  const category = inferCategory(blueprint);
  const tol = getTolerancesForCategory(category);

  const materialMap = new Map(blueprint.materials.map((m) => [m.id, m]));
  const partMap = new Map(blueprint.parts.map((p) => [p.id, p]));
  const hullMap = new Map<string, ConvexHullWorld>();
  const aabbMap = new Map<string, AABB>();

  // 1. Reference & Dimension checks
  for (const part of blueprint.parts) {
    if (!materialMap.has(part.materialId)) {
      issues.push({
        id: `ref-mat-${part.id}`,
        severity: "error",
        type: "invalid_reference",
        title: `Missing Material Reference on "${part.label}"`,
        message: `Part "${part.id}" references unknown materialId "${part.materialId}".`,
        partIds: [part.id],
        suggestion: `Assign a valid materialId from materials[].`,
      });
    }
    if (part.lengthMm <= 0 || part.widthMm <= 0 || part.thicknessMm <= 0) {
      issues.push({
        id: `dim-${part.id}`,
        severity: "error",
        type: "invalid_dimension",
        title: `Invalid Dimensions on "${part.label}"`,
        message: `Dimensions must be positive (${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm} mm).`,
        partIds: [part.id],
      });
    }
    const hull = getPartConvexHull(part);
    hullMap.set(part.id, hull);
    aabbMap.set(part.id, computePartAABB(part));
  }

  const pairJointTypes = new Map<string, Set<JointType>>();
  const connectionMap = new Map<string, Set<string>>();

  for (const conn of blueprint.connections) {
    const aExists = partMap.has(conn.partAId);
    const bExists = partMap.has(conn.partBId);
    if (!aExists || !bExists) {
      issues.push({
        id: `ref-conn-${conn.id}`,
        severity: "error",
        type: "invalid_reference",
        title: `Invalid Connection "${conn.id}"`,
        message: `Connection references missing part(s): partAId="${conn.partAId}", partBId="${conn.partBId}".`,
        partIds: [conn.partAId, conn.partBId].filter((id) => partMap.has(id)),
      });
      continue;
    }

    const key = pairKey(conn.partAId, conn.partBId);
    if (!pairJointTypes.has(key)) pairJointTypes.set(key, new Set());
    pairJointTypes.get(key)!.add(conn.jointType);

    if (!connectionMap.has(conn.partAId)) connectionMap.set(conn.partAId, new Set());
    if (!connectionMap.has(conn.partBId)) connectionMap.set(conn.partBId, new Set());
    connectionMap.get(conn.partAId)!.add(conn.partBId);
    connectionMap.get(conn.partBId)!.add(conn.partAId);
  }

  for (const step of blueprint.assemblySteps) {
    for (const pid of step.partIds) {
      if (!partMap.has(pid)) {
        issues.push({
          id: `ref-step-${step.stepNumber}-${pid}`,
          severity: "warning",
          type: "invalid_reference",
          title: `Unknown Part in Assembly Step ${step.stepNumber}`,
          message: `Assembly step "${step.title}" references missing partId "${pid}".`,
          partIds: [],
        });
      }
    }
  }

  // 2. Floor Penetration check (y = 0 is floor)
  for (const part of blueprint.parts) {
    const box = aabbMap.get(part.id)!;
    if (box.minY < -tol.floorPenetrationTol) {
      issues.push({
        id: `floor-${part.id}`,
        severity: "error",
        type: "floor_penetration",
        title: `Floor Penetration: "${part.label}"`,
        message: `"${part.label}" extends ${Math.abs(box.minY).toFixed(1)}mm below the floor plane (y = 0).`,
        partIds: [part.id],
        suggestion: `Raise center Y by ${Math.abs(box.minY).toFixed(1)}mm so bottom sits at y >= 0.`,
      });
    }
  }

  // 3. 3D Convex-Prism SAT Collision Detection (with AABB broad-phase & joint exemptions)
  const parts = blueprint.parts;
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const pA = parts[i];
      const pB = parts[j];
      const a = aabbMap.get(pA.id)!;
      const b = aabbMap.get(pB.id)!;

      const ox = axisOverlap(a.minX, a.maxX, b.minX, b.maxX);
      const oy = axisOverlap(a.minY, a.maxY, b.minY, b.maxY);
      const oz = axisOverlap(a.minZ, a.maxZ, b.minZ, b.maxZ);

      // Broad phase AABB check
      if (ox <= tol.collTol || oy <= tol.collTol || oz <= tol.collTol) {
        continue;
      }

      const hullA = hullMap.get(pA.id)!;
      const hullB = hullMap.get(pB.id)!;

      let minPenetration = Math.min(ox, oy, oz);
      if (!hullA.isAxisAlignedBox || !hullB.isAxisAlignedBox) {
        const sat = analyzePartsSAT(hullA, hullB);
        if (sat.separated || sat.minPenetration <= tol.collTol) {
          continue;
        }
        minPenetration = sat.minPenetration;
      }

      const joints = pairJointTypes.get(pairKey(pA.id, pB.id));
      const isDado = joints?.has("dado") ?? false;
      const isCraftOverlap =
        (joints?.has("glue_tab") || joints?.has("fold_crease") || joints?.has("slot_tab")) ??
        false;
      const isStructuralJoint =
        (joints?.has("bolted_gusset") ||
          joints?.has("weld") ||
          joints?.has("joist_hanger") ||
          joints?.has("base_plate") ||
          joints?.has("hex_bolt") ||
          joints?.has("rivet") ||
          joints?.has("self_drilling_screw") ||
          joints?.has("splice_plate")) ??
        false;

      if (isDado && minPenetration <= 8.5) {
        issues.push({
          id: `dado-${pA.id}-${pB.id}`,
          severity: "info",
          type: "dado_engagement",
          title: `Dado Groove Engagement`,
          message: `"${pA.label}" and "${pB.label}" engage by ${minPenetration.toFixed(1)}mm along their declared dado joint.`,
          partIds: [pA.id, pB.id],
        });
      } else if (
        isCraftOverlap &&
        minPenetration <= Math.max(2.5, Math.min(pA.thicknessMm, pB.thicknessMm) * 1.5)
      ) {
        issues.push({
          id: `craft-joint-${pA.id}-${pB.id}`,
          severity: "info",
          type: "dado_engagement",
          title: `Tab / Crease Engagement`,
          message: `"${pA.label}" and "${pB.label}" overlap by ${minPenetration.toFixed(1)}mm at their declared craft seam.`,
          partIds: [pA.id, pB.id],
        });
      } else if (isStructuralJoint && minPenetration <= 12.0) {
        issues.push({
          id: `struct-joint-${pA.id}-${pB.id}`,
          severity: "info",
          type: "dado_engagement",
          title: `Structural Joint Engagement`,
          message: `"${pA.label}" and "${pB.label}" engage by ${minPenetration.toFixed(1)}mm at their bolted/welded connection.`,
          partIds: [pA.id, pB.id],
        });
      } else {
        issues.push({
          id: `collision-${pA.id}-${pB.id}`,
          severity: "error",
          type: "collision",
          title: `Part Collision: "${pA.label}" & "${pB.label}"`,
          message: `3D penetration of ${minPenetration.toFixed(1)}mm (AABB overlap X=${ox.toFixed(1)}mm, Y=${oy.toFixed(1)}mm, Z=${oz.toFixed(1)}mm) exceeds the ${tol.collTol}mm tolerance.`,
          partIds: [pA.id, pB.id],
          suggestion: `Adjust positions or shorten "${pA.label}" / "${pB.label}" by at least ${minPenetration.toFixed(1)}mm along the overlapping axis.`,
        });
      }
    }
  }

  // 4. Support & Floating Parts Graph Check (BFS from floor y = 0)
  const adjacency = new Map<string, Set<string>>();
  for (const p of parts) adjacency.set(p.id, new Set());

  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const pA = parts[i];
      const pB = parts[j];
      const a = aabbMap.get(pA.id)!;
      const b = aabbMap.get(pB.id)!;
      const hullA = hullMap.get(pA.id)!;
      const hullB = hullMap.get(pB.id)!;
      const connectedByJoint = connectionMap.get(pA.id)?.has(pB.id) ?? false;

      let inContact = false;
      if (hullA.isAxisAlignedBox && hullB.isAxisAlignedBox) {
        inContact =
          boxesInContact(a, b, tol.contactGapTol, 0.5) ||
          (connectedByJoint && maxBoxGap(a, b) <= tol.connectedGapTol);
      } else {
        // Broad-phase AABB distance check before running SAT
        const gapBound = maxBoxGap(a, b);
        if (gapBound <= tol.connectedGapTol + 1.0) {
          const sat = analyzePartsSAT(hullA, hullB);
          inContact =
            !sat.separated ||
            sat.gap <= tol.contactGapTol ||
            (connectedByJoint && sat.gap <= tol.connectedGapTol);
        }
      }

      if (inContact) {
        adjacency.get(pA.id)!.add(pB.id);
        adjacency.get(pB.id)!.add(pA.id);
      }
    }
  }

  const grounded = new Set<string>();
  const queue: string[] = [];

  for (const p of parts) {
    const box = aabbMap.get(p.id)!;
    if (Math.abs(box.minY) <= tol.floorGroundTol) {
      grounded.add(p.id);
      queue.push(p.id);
    }
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const neighbor of adjacency.get(cur) ?? []) {
      if (!grounded.has(neighbor)) {
        grounded.add(neighbor);
        queue.push(neighbor);
      }
    }
  }

  for (const p of parts) {
    if (!grounded.has(p.id)) {
      const box = aabbMap.get(p.id)!;
      let nearestGap = Infinity;
      let nearestLabel = "floor";
      for (const other of parts) {
        if (other.id === p.id) continue;
        const g = maxBoxGap(box, aabbMap.get(other.id)!);
        if (g < nearestGap) {
          nearestGap = g;
          nearestLabel = other.label;
        }
      }
      issues.push({
        id: `float-${p.id}`,
        severity: "error",
        type: "floating_part",
        title: `Floating Part: "${p.label}"`,
        message: `"${p.label}" (bottom at y=${box.minY.toFixed(1)}mm) is not grounded to the floor or touching any supported part (nearest part "${nearestLabel}" is ${nearestGap.toFixed(1)}mm away).`,
        partIds: [p.id],
        suggestion: `Move "${p.label}" to make flush contact (<= ${tol.contactGapTol}mm gap) with a vertical support or add connecting legs/columns.`,
      });
    }
  }

  // 5. Material-Calibrated Unsupported Horizontal Span Check
  for (const panel of parts) {
    const mat = materialMap.get(panel.materialId);
    if (!mat) continue;
    if (mat.type === "masonry") continue;
    if (isSteeplyTilted(panel)) continue;

    const pBox = aabbMap.get(panel.id)!;
    // Ground-resting slabs or paper floor mats do not bend in midair
    if (pBox.minY <= tol.floorGroundTol) continue;

    const minSpanThreshold = mat.type === "paper_sheet" ? 120 : 500;
    const maxFlatHeight =
      mat.type === "concrete"
        ? Math.max(80, panel.thicknessMm + 16)
        : mat.type === "steel_section" || mat.type === "metal_tube" || mat.type === "lumber"
        ? Math.max(40, panel.thicknessMm + 16)
        : Math.max(36, panel.thicknessMm + 12);

    const isHorizontalElement =
      pBox.sizeY <= maxFlatHeight &&
      Math.max(pBox.sizeX, pBox.sizeZ) > minSpanThreshold &&
      pBox.sizeY < Math.max(pBox.sizeX, pBox.sizeZ) * 0.45;

    if (!isHorizontalElement) continue;

    // Furniture-style narrow sheet/thin-lumber gate keeps exact original threshold
    if (
      (mat.type === "sheet" || mat.type === "lumber") &&
      panel.thicknessMm <= 26 &&
      pBox.sizeY > 36
    ) {
      continue;
    }

    const spanAlongX = pBox.sizeX >= pBox.sizeZ;
    const spanMin = spanAlongX ? pBox.minX : pBox.minZ;
    const spanMax = spanAlongX ? pBox.maxX : pBox.maxZ;
    const perpMin = spanAlongX ? pBox.minZ : pBox.minX;
    const perpMax = spanAlongX ? pBox.maxZ : pBox.maxX;

    const supportIntervals: Array<[number, number]> = [];
    let hasLongitudinalStiffener = false;

    const yPad = category === "building" || category === "steel_structure" ? 8.0 : 4.5;
    const minOverlap = category === "paper_craft" ? 1.5 : 8;

    for (const sup of parts) {
      if (sup.id === panel.id) continue;
      const sBox = aabbMap.get(sup.id)!;
      const sMat = materialMap.get(sup.materialId);

      const sSpanMin = spanAlongX ? sBox.minX : sBox.minZ;
      const sSpanMax = spanAlongX ? sBox.maxX : sBox.maxZ;
      const sPerpMin = spanAlongX ? sBox.minZ : sBox.minX;
      const sPerpMax = spanAlongX ? sBox.maxZ : sBox.maxX;

      const perpOverlap = axisOverlap(perpMin, perpMax, sPerpMin, sPerpMax);
      const spanOverlap = axisOverlap(spanMin, spanMax, sSpanMin, sSpanMax);
      const spanGap = axisGap(spanMin, spanMax, sSpanMin, sSpanMax);

      // Underneath support (leg, column, wall, vertical divider, plinth, apron, beam)
      const touchesUnder =
        sBox.maxY >= pBox.minY - yPad &&
        sBox.maxY <= pBox.minY + yPad &&
        perpOverlap >= minOverlap &&
        spanOverlap >= minOverlap;

      // Side capture (panel captured between vertical sides, columns, or recessed dado)
      const capturesSide =
        sBox.minY <= pBox.minY + yPad &&
        sBox.maxY >= pBox.maxY - yPad &&
        perpOverlap >= minOverlap &&
        spanGap <= tol.contactGapTol + 1.0;

      // Back panel / shear wall bracing along span
      const backBrace =
        sBox.sizeY >= (mat.type === "paper_sheet" ? 30 : 120) &&
        sBox.minY <= pBox.minY + 4.0 &&
        sBox.maxY >= pBox.maxY - 4.0 &&
        axisGap(perpMin, perpMax, sPerpMin, sPerpMax) <= tol.contactGapTol + 1.0 &&
        spanOverlap >= (spanMax - spanMin) * 0.7;

      if (touchesUnder) {
        const clampedStart = Math.max(spanMin, sSpanMin);
        const clampedEnd = Math.min(spanMax, sSpanMax);
        if (clampedEnd > clampedStart) {
          supportIntervals.push([clampedStart, clampedEnd]);
        }
        const isRailOrTube =
          sBox.sizeY >= 36 || sMat?.type === "metal_tube" || sMat?.type === "steel_section";
        if (isRailOrTube && clampedEnd - clampedStart >= (spanMax - spanMin) * 0.6) {
          hasLongitudinalStiffener = true;
        }
      } else if (capturesSide) {
        const clampedStart = Math.max(spanMin, sSpanMin - 3);
        const clampedEnd = Math.min(spanMax, sSpanMax + 3);
        supportIntervals.push([
          Math.max(spanMin, Math.min(clampedStart, clampedEnd)),
          Math.min(spanMax, Math.max(clampedStart, clampedEnd)),
        ]);
      } else if (backBrace) {
        hasLongitudinalStiffener = true;
      }
    }

    const merged = mergeIntervals(supportIntervals);
    let maxUnsupported = 0;

    if (merged.length === 0) {
      maxUnsupported = spanMax - spanMin;
    } else {
      maxUnsupported = Math.max(maxUnsupported, merged[0][0] - spanMin);
      for (let i = 1; i < merged.length; i++) {
        maxUnsupported = Math.max(maxUnsupported, merged[i][0] - merged[i - 1][1]);
      }
      maxUnsupported = Math.max(maxUnsupported, spanMax - merged[merged.length - 1][1]);
    }

    const thickness = Math.min(panel.thicknessMm, pBox.sizeY);
    const stiffenerMult = hasLongitudinalStiffener ? 1.45 : 1.0;

    let warnLimit = 1150 * stiffenerMult;
    let errLimit = 1600 * stiffenerMult;

    if (mat.type === "paper_sheet") {
      if (thickness <= 1.5) {
        warnLimit = 260 * stiffenerMult;
        errLimit = 420 * stiffenerMult;
      } else {
        warnLimit = 360 * stiffenerMult;
        errLimit = 550 * stiffenerMult;
      }
    } else if (mat.type === "steel_section" || mat.type === "metal_tube") {
      warnLimit = Math.max(5500, pBox.sizeY * 42) * stiffenerMult;
      errLimit = Math.max(9500, pBox.sizeY * 70) * stiffenerMult;
    } else if (mat.type === "concrete") {
      warnLimit = Math.max(4500, pBox.sizeY * 28) * stiffenerMult;
      errLimit = Math.max(7500, pBox.sizeY * 45) * stiffenerMult;
    } else if (mat.type === "glass") {
      warnLimit = 1500 * stiffenerMult;
      errLimit = 2400 * stiffenerMult;
    } else if (mat.type === "lumber" && thickness > 26) {
      warnLimit = Math.max(2400, pBox.sizeY * 22) * stiffenerMult;
      errLimit = Math.max(3600, pBox.sizeY * 32) * stiffenerMult;
    } else if (mat.type === "sheet" && thickness >= 60) {
      // Insulated SIP / structural composite decking panels
      warnLimit = thickness * 28 * stiffenerMult;
      errLimit = thickness * 42 * stiffenerMult;
    } else {
      // Standard plywood / thin lumber woodworking rules (preserved identically)
      if (thickness <= 12.5) {
        warnLimit = 600 * stiffenerMult;
        errLimit = 900 * stiffenerMult;
      } else if (thickness <= 19) {
        warnLimit = 900 * stiffenerMult;
        errLimit = 1300 * stiffenerMult;
      }
    }

    if (maxUnsupported > errLimit) {
      issues.push({
        id: `span-err-${panel.id}`,
        severity: "error",
        type: "unsupported_span",
        title: `Excessive Unsupported Span: "${panel.label}"`,
        message: `${thickness.toFixed(thickness < 3 ? 1 : 0)}mm "${panel.label}" spans ${maxUnsupported.toFixed(0)}mm unsupported (limit ${Math.round(warnLimit)}mm, critical > ${Math.round(errLimit)}mm).`,
        partIds: [panel.id],
        suggestion: `Add an intermediate support column/divider, longitudinal beam/apron, or increase member depth/thickness.`,
      });
    } else if (maxUnsupported > warnLimit) {
      issues.push({
        id: `span-warn-${panel.id}`,
        severity: "warning",
        type: "unsupported_span",
        title: `Long Unsupported Span: "${panel.label}"`,
        message: `${thickness.toFixed(thickness < 3 ? 1 : 0)}mm "${panel.label}" has an unsupported clear span of ${maxUnsupported.toFixed(0)}mm (recommended <= ${Math.round(warnLimit)}mm to prevent sag).`,
        partIds: [panel.id],
        suggestion: `Consider adding a middle divider/column, purlin/stretcher rail, or upgrading section thickness.`,
      });
    }
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const infos = issues.filter((i) => i.severity === "info").length;

  return {
    valid: errors === 0,
    issues,
    summary: {
      errors,
      warnings,
      infos,
      groundedPartCount: grounded.size,
      totalPartCount: parts.length,
    },
  };
}

/**
 * Formats validation errors into a concise prompt block for the Gemini repair loop.
 */
export function formatValidationReportForAI(
  result: ValidationResult,
  blueprint: FurnitureBlueprint
): string {
  const partLookup = new Map(blueprint.parts.map((p) => [p.id, p]));
  const critical = result.issues.filter((i) => i.severity === "error" || i.severity === "warning");

  const lines = critical.map((issue, idx) => {
    const details = issue.partIds
      .map((pid) => {
        const p = partLookup.get(pid);
        if (!p) return pid;
        const aabb = computePartAABB(p);
        return `${p.id} ("${p.label}" shape=${p.shape ?? "box"}: L=${p.lengthMm}, W=${p.widthMm}, T=${p.thicknessMm}, pos=[${p.position.join(",")}], rot=[${p.rotation.map((r) => r.toFixed(3)).join(",")}], AABB Y=[${aabb.minY.toFixed(1)}..${aabb.maxY.toFixed(1)}], X=[${aabb.minX.toFixed(1)}..${aabb.maxX.toFixed(1)}], Z=[${aabb.minZ.toFixed(1)}..${aabb.maxZ.toFixed(1)}])`;
      })
      .join(" | ");
    return `${idx + 1}. [${issue.severity.toUpperCase()} - ${issue.type}] ${issue.message}${
      issue.suggestion ? ` Fix: ${issue.suggestion}` : ""
    }${details ? `\n   Affected: ${details}` : ""}`;
  });

  return [
    `Validation Summary: ${result.summary.errors} error(s), ${result.summary.warnings} warning(s).`,
    ...lines,
  ].join("\n");
}

