import type {
  FurnitureBlueprint,
  Part,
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
): [number, number, number] {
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

/**
 * Computes world-space Axis-Aligned Bounding Box in millimeters for a Part.
 * Local board dimensions: X = lengthMm, Y = thicknessMm, Z = widthMm.
 */
export function computePartAABB(part: Part): AABB {
  const hx = part.lengthMm / 2;
  const hy = part.thicknessMm / 2;
  const hz = part.widthMm / 2;

  const [rx, ry, rz] = part.rotation;
  const [px, py, pz] = part.position;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const [rxv, ryv, rzv] = rotateEulerXYZ(
          sx * hx,
          sy * hy,
          sz * hz,
          rx,
          ry,
          rz
        );
        const wx = px + rxv;
        const wy = py + ryv;
        const wz = pz + rzv;

        if (wx < minX) minX = wx;
        if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy;
        if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz;
        if (wz > maxZ) maxZ = wz;
      }
    }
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

/**
 * Validates structural integrity, floor grounding, AABB collisions,
 * and unsupported horizontal spans for a parametric furniture blueprint.
 */
export function validateBlueprint(blueprint: FurnitureBlueprint): ValidationResult {
  const issues: ValidationIssue[] = [];
  const materialMap = new Map(blueprint.materials.map((m) => [m.id, m]));
  const partMap = new Map(blueprint.parts.map((p) => [p.id, p]));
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
    aabbMap.set(part.id, computePartAABB(part));
  }

  const dadoPairs = new Set<string>();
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

    if (conn.jointType === "dado") {
      dadoPairs.add(pairKey(conn.partAId, conn.partBId));
    }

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
    if (box.minY < -1.5) {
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

  // 3. AABB Collision Detection (1mm tolerance)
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

      if (ox > 1.0 && oy > 1.0 && oz > 1.0) {
        const minPenetration = Math.min(ox, oy, oz);
        const isDado = dadoPairs.has(pairKey(pA.id, pB.id));
        if (isDado && minPenetration <= 8.5) {
          issues.push({
            id: `dado-${pA.id}-${pB.id}`,
            severity: "info",
            type: "dado_engagement",
            title: `Dado Groove Engagement`,
            message: `"${pA.label}" and "${pB.label}" engage by ${minPenetration.toFixed(1)}mm along their declared dado joint.`,
            partIds: [pA.id, pB.id],
          });
        } else {
          issues.push({
            id: `collision-${pA.id}-${pB.id}`,
            severity: "error",
            type: "collision",
            title: `Board Collision: "${pA.label}" & "${pB.label}"`,
            message: `Overlap of X=${ox.toFixed(1)}mm, Y=${oy.toFixed(1)}mm, Z=${oz.toFixed(1)}mm exceeds the 1mm tolerance.`,
            partIds: [pA.id, pB.id],
            suggestion: `Adjust positions or shorten "${pA.label}" / "${pB.label}" by at least ${minPenetration.toFixed(1)}mm along the overlapping axis.`,
          });
        }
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
      const connectedByJoint = connectionMap.get(pA.id)?.has(pB.id) ?? false;

      if (
        boxesInContact(a, b, 2.5, 0.5) ||
        (connectedByJoint && maxBoxGap(a, b) <= 6.0)
      ) {
        adjacency.get(pA.id)!.add(pB.id);
        adjacency.get(pB.id)!.add(pA.id);
      }
    }
  }

  const grounded = new Set<string>();
  const queue: string[] = [];

  for (const p of parts) {
    const box = aabbMap.get(p.id)!;
    if (Math.abs(box.minY) <= 2.5) {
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
        suggestion: `Move "${p.label}" to make flush contact (<= 2.5mm gap) with a vertical support or add connecting legs/sides.`,
      });
    }
  }

  // 5. Unsupported Horizontal Span Check
  // - > 900mm for <= 18mm plywood (warn > 900, error > 1300)
  // - > 600mm for <= 12mm plywood (warn > 600, error > 900)
  for (const panel of parts) {
    const mat = materialMap.get(panel.materialId);
    if (!mat) continue;
    const pBox = aabbMap.get(panel.id)!;

    const isHorizontalPanel =
      pBox.sizeY <= 36 &&
      Math.max(pBox.sizeX, pBox.sizeZ) > 500 &&
      (mat.type === "sheet" || (mat.type === "lumber" && panel.thicknessMm <= 26));

    if (!isHorizontalPanel) continue;

    const spanAlongX = pBox.sizeX >= pBox.sizeZ;
    const spanMin = spanAlongX ? pBox.minX : pBox.minZ;
    const spanMax = spanAlongX ? pBox.maxX : pBox.maxZ;
    const perpMin = spanAlongX ? pBox.minZ : pBox.minX;
    const perpMax = spanAlongX ? pBox.maxZ : pBox.maxX;

    const supportIntervals: Array<[number, number]> = [];
    let hasLongitudinalStiffener = false;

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

      // Underneath support (leg, vertical divider, plinth, apron, stretcher)
      const touchesUnder =
        sBox.maxY >= pBox.minY - 3.5 &&
        sBox.maxY <= pBox.minY + 4.5 &&
        perpOverlap >= 8 &&
        spanOverlap >= 8;

      // Side capture (panel captured between vertical sides or recessed dado)
      const capturesSide =
        sBox.minY <= pBox.minY + 3.0 &&
        sBox.maxY >= pBox.maxY - 3.0 &&
        perpOverlap >= 20 &&
        spanGap <= 3.0;

      // Back panel bracing along span (a vertical rear panel screwed/dadoed behind the shelf prevents sag)
      const backBrace =
        sBox.sizeY >= 120 &&
        sBox.minY <= pBox.minY + 2.0 &&
        sBox.maxY >= pBox.maxY - 2.0 &&
        axisGap(perpMin, perpMax, sPerpMin, sPerpMax) <= 3.0 &&
        spanOverlap >= (spanMax - spanMin) * 0.7;

      if (touchesUnder) {
        const clampedStart = Math.max(spanMin, sSpanMin);
        const clampedEnd = Math.min(spanMax, sSpanMax);
        if (clampedEnd > clampedStart) {
          supportIntervals.push([clampedStart, clampedEnd]);
        }
        // Check if this is a stiffening apron / steel frame running under the span
        const isRailOrTube =
          sBox.sizeY >= 36 || sMat?.type === "metal_tube";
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
      // Left overhang
      maxUnsupported = Math.max(maxUnsupported, merged[0][0] - spanMin);
      // Gaps between supports
      for (let i = 1; i < merged.length; i++) {
        maxUnsupported = Math.max(maxUnsupported, merged[i][0] - merged[i - 1][1]);
      }
      // Right overhang
      maxUnsupported = Math.max(maxUnsupported, spanMax - merged[merged.length - 1][1]);
    }

    const thickness = Math.min(panel.thicknessMm, pBox.sizeY);
    const stiffenerMult = hasLongitudinalStiffener ? 1.45 : 1.0;

    let warnLimit = 1150 * stiffenerMult;
    let errLimit = 1600 * stiffenerMult;
    if (thickness <= 12.5) {
      warnLimit = 600 * stiffenerMult;
      errLimit = 900 * stiffenerMult;
    } else if (thickness <= 19) {
      warnLimit = 900 * stiffenerMult;
      errLimit = 1300 * stiffenerMult;
    }

    if (maxUnsupported > errLimit) {
      issues.push({
        id: `span-err-${panel.id}`,
        severity: "error",
        type: "unsupported_span",
        title: `Excessive Unsupported Span: "${panel.label}"`,
        message: `${thickness.toFixed(0)}mm "${panel.label}" spans ${maxUnsupported.toFixed(0)}mm unsupported (limit ${Math.round(warnLimit)}mm, critical > ${Math.round(errLimit)}mm).`,
        partIds: [panel.id],
        suggestion: `Add a center vertical divider, longitudinal apron rail, or increase board thickness.`,
      });
    } else if (maxUnsupported > warnLimit) {
      issues.push({
        id: `span-warn-${panel.id}`,
        severity: "warning",
        type: "unsupported_span",
        title: `Long Unsupported Span: "${panel.label}"`,
        message: `${thickness.toFixed(0)}mm "${panel.label}" has an unsupported clear span of ${maxUnsupported.toFixed(0)}mm (recommended <= ${Math.round(warnLimit)}mm to prevent sag).`,
        partIds: [panel.id],
        suggestion: `Consider adding a middle divider, stretcher rail, or upgrading to thicker plywood.`,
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
        return `${p.id} ("${p.label}": L=${p.lengthMm}, W=${p.widthMm}, T=${p.thicknessMm}, pos=[${p.position.join(",")}], rot=[${p.rotation.map((r) => r.toFixed(3)).join(",")}], AABB Y=[${aabb.minY.toFixed(1)}..${aabb.maxY.toFixed(1)}], X=[${aabb.minX.toFixed(1)}..${aabb.maxX.toFixed(1)}], Z=[${aabb.minZ.toFixed(1)}..${aabb.maxZ.toFixed(1)}])`;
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
