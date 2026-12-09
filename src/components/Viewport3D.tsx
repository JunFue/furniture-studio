"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Edges,
  Grid,
  Line,
  OrbitControls,
} from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import {
  AlertTriangle,
  Camera,
  Eye,
  Focus,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  Scan,
  Wrench,
  X,
} from "lucide-react";
import {
  clearProceduralTextureCache,
  getDimensionBadgeTexture,
  getProceduralMaterialTexture,
} from "@/lib/woodTextures";
import {
  formatDim,
  type Connection,
  type FurnitureBlueprint,
  type JointType,
  type Material,
  type Part,
  type ValidationResult,
  type Vec3,
} from "@/types/furniture";

export type CameraPreset = "iso" | "front" | "side" | "top";

export interface ViewportActions {
  captureSnapshot: () => string | null;
  setCameraPreset: (preset: CameraPreset) => void;
  focusPoint: (pointMm: Vec3, viewSpanMm?: number) => void;
}

interface Viewport3DProps {
  blueprint: FurnitureBlueprint;
  validation: ValidationResult;
  selectedPartId: string | null;
  onSelectPart: (partId: string | null) => void;
  explodeFactor: number;
  activeStep: number | null;
  xrayMode: boolean;
  showJoinery: boolean;
  showDimensions: boolean;
  showEdgeBanding: boolean;
  isVisible?: boolean;
  onToggleXray: () => void;
  onToggleJoinery: () => void;
  onToggleDimensions: () => void;
  onToggleEdgeBanding: () => void;
  onExplodeChange: (val: number) => void;
  onRegisterActions?: (actions: ViewportActions) => void;
}

class ViewportErrorBoundary extends React.Component<
  { children: React.ReactNode; onRetry: () => void },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; onRetry: () => void }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : "WebGL context initialization failed.",
    };
  }

  componentDidCatch() {
    clearProceduralTextureCache();
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#EFECE5] p-6 text-center">
          <AlertTriangle className="h-7 w-7 text-[#B45309]" />
          <p className="mt-2 text-sm font-semibold text-[#1C1917]">
            3D WebGL Viewport Paused
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#57534E]">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: "" });
              this.props.onRetry();
            }}
            className="mt-3 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B45309]"
          >
            Retry 3D Viewport
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const JOINT_COLORS: Record<JointType, string> = {
  pocket_screw: "#EA580C",
  wood_dowel: "#15803D",
  butt_screw: "#2563EB",
  l_bracket: "#52525B",
  dado: "#D97706",
  cam_lock: "#0D9488",
  glue_tab: "#EC4899",
  fold_crease: "#A855F7",
  slot_tab: "#14B8A6",
  bolted_gusset: "#3B82F6",
  weld: "#EF4444",
  base_plate: "#0F766E",
  framing_nail: "#78716C",
  joist_hanger: "#64748B",
  anchor_bolt: "#0369A1",
  mortar: "#A8A29E",
  glazing_seal: "#06B6D4",
  hex_bolt: "#1D4ED8",
  rivet: "#B45309",
  self_drilling_screw: "#65A30D",
  splice_plate: "#4338CA",
};

function computeExplodedPositionMeters(
  part: Part,
  blueprint: FurnitureBlueprint,
  explodeFactor: number
): [number, number, number] {
  const bx = part.position[0] / 1000;
  const by = part.position[1] / 1000;
  const bz = part.position[2] / 1000;

  if (explodeFactor <= 0.001) return [bx, by, bz];

  const maxSpan =
    Math.max(
      blueprint.metadata.overallWidthMm,
      blueprint.metadata.overallDepthMm,
      blueprint.metadata.overallHeightMm
    ) / 1000;
  const s = Math.max(0.06, Math.min(2.2, maxSpan * 0.12));

  const centerY = blueprint.metadata.overallHeightMm / 2000;
  let dx = bx * 0.45;
  let dy = (by - centerY) * 0.42;
  let dz = bz * 0.45;

  const role = part.role.toLowerCase();
  if (role.includes("back")) dz -= s * 1.15;
  if (role.includes("top") || role.includes("roof") || role.includes("rafter")) {
    dy += s * 1.1;
  }
  if (role.includes("purlin") || role.includes("strut") || role.includes("brace")) {
    dy += s * 0.55;
  }
  if (role.includes("gusset") || role.includes("splice")) {
    dz += bz >= 0 ? s * 0.35 : -s * 0.35;
  }
  if (role.includes("base_plate")) dy += s * 0.25;
  if (role.includes("bottom") || role.includes("footing") || role.includes("slab")) {
    dy -= s * 0.3;
  }
  if (role.includes("left")) dx -= s * 0.85;
  if (role.includes("right")) dx += s * 0.85;
  if (role.includes("shelf")) dz += s * 0.75;
  if (role.includes("leg") || role.includes("post") || role.includes("column")) {
    dy -= s * 0.35;
  }

  const halfH = Math.min(part.thicknessMm, part.lengthMm, part.widthMm) / 2000;
  const explodedY = Math.max(halfH, by + dy * explodeFactor);

  return [bx + dx * explodeFactor, explodedY, bz + dz * explodeFactor];
}

interface BoardMeshProps {
  part: Part;
  material: Material | undefined;
  blueprint: FurnitureBlueprint;
  explodeFactor: number;
  isSelected: boolean;
  isHovered: boolean;
  isCurrentStepHighlight: boolean;
  issueSeverity: "error" | "warning" | null;
  xrayMode: boolean;
  showEdgeBanding: boolean;
  onSelect: () => void;
  onHoverChange: (hovered: boolean) => void;
}

const BoardMesh = React.memo(function BoardMesh({
  part,
  material,
  blueprint,
  explodeFactor,
  isSelected,
  isHovered,
  isCurrentStepHighlight,
  issueSeverity,
  xrayMode,
  showEdgeBanding,
  onSelect,
  onHoverChange,
}: BoardMeshProps) {
  const L = part.lengthMm / 1000;
  const T = part.thicknessMm / 1000;
  const W = part.widthMm / 1000;
  const shape = part.shape ?? "box";

  const pos = computeExplodedPositionMeters(part, blueprint, explodeFactor);

  const texture = useMemo(() => {
    const color = material?.colorHex ?? "#DEC29B";
    const isWood = material?.woodGrain ?? true;
    const rotate90 = part.grainDirection === "width";
    return getProceduralMaterialTexture(color, isWood, rotate90, material?.type);
  }, [material?.colorHex, material?.woodGrain, material?.type, part.grainDirection]);

  const extrudeGeom = useMemo(() => {
    if (shape !== "gable" && shape !== "wedge") return null;
    const s = new THREE.Shape();
    const hx = L / 2;
    const hz = W / 2;
    if (shape === "gable") {
      s.moveTo(-hx, -hz);
      s.lineTo(hx, -hz);
      s.lineTo(0, hz);
    } else {
      s.moveTo(-hx, -hz);
      s.lineTo(hx, -hz);
      s.lineTo(-hx, hz);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: T,
      bevelEnabled: false,
    });
    g.translate(0, 0, -T / 2);
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  }, [shape, L, T, W]);

  useEffect(() => {
    return () => {
      extrudeGeom?.dispose();
    };
  }, [extrudeGeom]);

  const edgeColor = useMemo(() => {
    if (issueSeverity === "error") return "#DC2626";
    if (isSelected) return "#B45309";
    if (issueSeverity === "warning") return "#D97706";
    if (isCurrentStepHighlight) return "#0284C7";
    if (isHovered) return "#78350F";
    return "#3E362E";
  }, [issueSeverity, isSelected, isCurrentStepHighlight, isHovered]);

  const isGlass = material?.type === "glass";
  const isVellum =
    material?.type === "paper_sheet" &&
    /vellum|translucent|diffuser/i.test(material?.name ?? "");
  const isSteel =
    material?.type === "steel_section" ||
    material?.type === "metal_tube" ||
    (material?.type === "sheet" &&
      /steel|plate|gusset|splice/i.test(material?.name ?? ""));

  const isTransparent = xrayMode || isGlass || isVellum;
  const opacity = xrayMode ? 0.22 : isGlass ? 0.36 : isVellum ? 0.78 : 1;
  const roughness = isGlass
    ? 0.08
    : isSteel
    ? 0.34
    : material?.type === "paper_sheet"
    ? 0.88
    : material?.type === "concrete" || material?.type === "masonry"
    ? 0.92
    : 0.72;
  const metalness = isGlass ? 0.15 : isSteel ? 0.68 : 0.03;

  const matColor = xrayMode
    ? isSelected
      ? "#F59E0B"
      : "#9CA3AF"
    : isSelected
    ? "#FDE68A"
    : "#FFFFFF";
  const matEmissive =
    issueSeverity === "error"
      ? "#991B1B"
      : isSelected
      ? "#B45309"
      : isHovered
      ? "#78350F"
      : "#000000";
  const matEmissiveIntensity =
    issueSeverity === "error"
      ? 0.22
      : isSelected
      ? 0.16
      : isHovered
      ? 0.08
      : 0;

  const renderMaterial = () => (
    <meshStandardMaterial
      map={xrayMode ? null : texture}
      color={matColor}
      roughness={roughness}
      metalness={metalness}
      transparent={isTransparent}
      opacity={opacity}
      depthWrite={!isGlass && !xrayMode}
      emissive={matEmissive}
      emissiveIntensity={matEmissiveIntensity}
    />
  );

  // Edge banding line coordinates in local box space (X=L, Y=T, Z=W)
  const edgeBandingSegments = useMemo(() => {
    if (!showEdgeBanding || shape !== "box") return [];
    const segs: Array<[[number, number, number], [number, number, number]]> = [];
    const hx = L / 2 + 0.001;
    const hy = T / 2 + 0.001;
    const hz = W / 2 + 0.001;

    if (part.edgeBanding.top) {
      segs.push([
        [-hx, hy, hz],
        [hx, hy, hz],
      ]);
    }
    if (part.edgeBanding.bottom) {
      segs.push([
        [-hx, hy, -hz],
        [hx, hy, -hz],
      ]);
    }
    if (part.edgeBanding.left) {
      segs.push([
        [-hx, hy, -hz],
        [-hx, hy, hz],
      ]);
    }
    if (part.edgeBanding.right) {
      segs.push([
        [hx, hy, -hz],
        [hx, hy, hz],
      ]);
    }
    return segs;
  }, [L, T, W, part.edgeBanding, showEdgeBanding, shape]);

  const interactionProps = {
    castShadow: !isGlass,
    receiveShadow: true,
    onClick: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onSelect();
    },
    onPointerOver: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onHoverChange(true);
      document.body.style.cursor = "pointer";
    },
    onPointerOut: (e: { stopPropagation: () => void }) => {
      e.stopPropagation();
      onHoverChange(false);
      document.body.style.cursor = "auto";
    },
  };

  const edgeLineWidth = isSelected || issueSeverity === "error" ? 2 : 1;

  // I-beam profile: top & bottom flanges along Y + centered vertical web
  const flangeT = Math.min(T * 0.28, Math.max(T * 0.13, 0.008));
  const webT = Math.min(W * 0.32, Math.max(W * 0.11, 0.006));
  const webH = Math.max(0.004, T - 2 * flangeT);
  const cylR = Math.max(0.004, Math.min(W, T) / 2);

  return (
    <group position={pos} rotation={part.rotation}>
      {shape === "i_beam" ? (
        <group>
          <mesh position={[0, (T - flangeT) / 2, 0]} {...interactionProps}>
            <boxGeometry args={[L, flangeT, W]} />
            {renderMaterial()}
            <Edges threshold={15} color={edgeColor} lineWidth={edgeLineWidth} />
          </mesh>
          <mesh position={[0, -(T - flangeT) / 2, 0]} {...interactionProps}>
            <boxGeometry args={[L, flangeT, W]} />
            {renderMaterial()}
            <Edges threshold={15} color={edgeColor} lineWidth={edgeLineWidth} />
          </mesh>
          <mesh position={[0, 0, 0]} {...interactionProps}>
            <boxGeometry args={[L, webH, webT]} />
            {renderMaterial()}
            <Edges threshold={15} color={edgeColor} lineWidth={edgeLineWidth} />
          </mesh>
        </group>
      ) : shape === "cylinder" ? (
        <mesh rotation={[0, 0, Math.PI / 2]} {...interactionProps}>
          <cylinderGeometry args={[cylR, cylR, L, 20]} />
          {renderMaterial()}
          <Edges threshold={18} color={edgeColor} lineWidth={edgeLineWidth} />
        </mesh>
      ) : (shape === "gable" || shape === "wedge") && extrudeGeom ? (
        <mesh geometry={extrudeGeom} {...interactionProps}>
          {renderMaterial()}
          <Edges threshold={15} color={edgeColor} lineWidth={edgeLineWidth} />
        </mesh>
      ) : (
        <mesh {...interactionProps}>
          <boxGeometry args={[L, T, W]} />
          {renderMaterial()}
          <Edges threshold={15} color={edgeColor} lineWidth={edgeLineWidth} />
        </mesh>
      )}

      {edgeBandingSegments.map((pts, idx) => (
        <Line key={idx} points={pts} color="#D97706" lineWidth={3} />
      ))}
    </group>
  );
});

interface SelectedJointInfo {
  connection: Connection;
  anchorPoint: Vec3;
  anchorIndex: number;
}

interface JoineryMarkersProps {
  blueprint: FurnitureBlueprint;
  explodeFactor: number;
  activeStep: number | null;
  selectedConnectionId: string | null;
  onSelectConnection: (info: SelectedJointInfo) => void;
}

const FastenerAssemblyMesh = React.memo(function FastenerAssemblyMesh({
  connection,
  isSelected,
}: {
  connection: Connection;
  isSelected: boolean;
}) {
  const fd = connection.fastenerDetail!;
  const r = Math.max(0.003, fd.diameterMm / 1000 / 2);
  const len = Math.max(0.012, fd.lengthMm / 1000);
  const washerH = Math.max(0.0025, r * 0.32);
  const headH = Math.max(0.006, r * 1.25);
  const nutH = Math.max(0.007, r * 1.45);
  const gripHalf = Math.max(len * 0.41, len / 2 - headH * 0.45);

  const highlightEmissive = isSelected ? "#F59E0B" : "#000000";
  const highlightIntensity = isSelected ? 0.55 : 0;

  if (fd.kind === "hex_bolt_nut") {
    return (
      <group>
        {/* Threaded steel shank */}
        <mesh>
          <cylinderGeometry args={[r, r, len, 8]} />
          <meshStandardMaterial
            color="#475569"
            metalness={0.75}
            roughness={0.35}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Bolt head side washer */}
        {fd.includeWasher !== false && (
          <mesh position={[0, gripHalf + washerH / 2, 0]}>
            <cylinderGeometry args={[r * 2.15, r * 2.15, washerH, 12]} />
            <meshStandardMaterial
              color="#EAB308"
              metalness={0.68}
              roughness={0.28}
              emissive={highlightEmissive}
              emissiveIntensity={highlightIntensity}
            />
          </mesh>
        )}
        {/* 6-sided Hex Bolt Head */}
        <mesh
          position={[
            0,
            gripHalf + (fd.includeWasher !== false ? washerH : 0) + headH / 2,
            0,
          ]}
        >
          <cylinderGeometry args={[r * 1.78, r * 1.78, headH, 6]} />
          <meshStandardMaterial
            color="#E2E8F0"
            metalness={0.8}
            roughness={0.22}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Nut side washer */}
        {fd.includeWasher !== false && (
          <mesh position={[0, -(gripHalf + washerH / 2), 0]}>
            <cylinderGeometry args={[r * 2.15, r * 2.15, washerH, 12]} />
            <meshStandardMaterial
              color="#EAB308"
              metalness={0.68}
              roughness={0.28}
              emissive={highlightEmissive}
              emissiveIntensity={highlightIntensity}
            />
          </mesh>
        )}
        {/* 6-sided Hex Nut */}
        {fd.includeNut !== false && (
          <mesh
            position={[
              0,
              -(gripHalf + (fd.includeWasher !== false ? washerH : 0) + nutH / 2),
              0,
            ]}
          >
            <cylinderGeometry args={[r * 1.78, r * 1.78, nutH, 6]} />
            <meshStandardMaterial
              color="#94A3B8"
              metalness={0.78}
              roughness={0.26}
              emissive={highlightEmissive}
              emissiveIntensity={highlightIntensity}
            />
          </mesh>
        )}
      </group>
    );
  }

  if (fd.kind === "anchor_bolt_nut") {
    return (
      <group>
        {/* Threaded anchor stud protruding above base plate top face */}
        <mesh position={[0, len * 0.32, 0]}>
          <cylinderGeometry args={[r, r, len * 1.1, 8]} />
          <meshStandardMaterial
            color="#64748B"
            metalness={0.78}
            roughness={0.3}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Heavy base plate washer */}
        {fd.includeWasher !== false && (
          <mesh position={[0, washerH * 0.65, 0]}>
            <cylinderGeometry args={[r * 2.25, r * 2.25, washerH * 1.3, 12]} />
            <meshStandardMaterial
              color="#EAB308"
              metalness={0.68}
              roughness={0.28}
              emissive={highlightEmissive}
              emissiveIntensity={highlightIntensity}
            />
          </mesh>
        )}
        {/* Primary leveling hex nut */}
        {fd.includeNut !== false && (
          <>
            <mesh position={[0, washerH * 1.3 + nutH * 0.5, 0]}>
              <cylinderGeometry args={[r * 1.8, r * 1.8, nutH, 6]} />
              <meshStandardMaterial
                color="#E2E8F0"
                metalness={0.82}
                roughness={0.22}
                emissive={highlightEmissive}
                emissiveIntensity={highlightIntensity}
              />
            </mesh>
            {/* Secondary lock hex nut */}
            <mesh position={[0, washerH * 1.3 + nutH * 1.55, 0]}>
              <cylinderGeometry args={[r * 1.8, r * 1.8, nutH * 0.9, 6]} />
              <meshStandardMaterial
                color="#CBD5E1"
                metalness={0.82}
                roughness={0.24}
                emissive={highlightEmissive}
                emissiveIntensity={highlightIntensity}
              />
            </mesh>
          </>
        )}
      </group>
    );
  }

  if (fd.kind === "rivet") {
    const halfSpan = len / 2;
    return (
      <group>
        {/* Rivet cylindrical shank */}
        <mesh>
          <cylinderGeometry args={[r, r, len, 8]} />
          <meshStandardMaterial
            color="#92400E"
            metalness={0.74}
            roughness={0.32}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Hot-driven dome head (+axis) */}
        <mesh position={[0, halfSpan, 0]} scale={[1, 0.65, 1]}>
          <sphereGeometry args={[r * 1.75, 10, 8]} />
          <meshStandardMaterial
            color="#D97706"
            metalness={0.72}
            roughness={0.28}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Bucked tail dome (-axis) */}
        <mesh position={[0, -halfSpan, 0]} scale={[1, 0.6, 1]}>
          <sphereGeometry args={[r * 1.55, 10, 8]} />
          <meshStandardMaterial
            color="#B45309"
            metalness={0.72}
            roughness={0.32}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
      </group>
    );
  }

  if (fd.kind === "hex_screw") {
    return (
      <group>
        {/* Bonded sealing washer */}
        {fd.includeWasher !== false && (
          <mesh position={[0, washerH / 2, 0]}>
            <cylinderGeometry args={[r * 2.2, r * 2.2, washerH, 12]} />
            <meshStandardMaterial
              color="#334155"
              metalness={0.5}
              roughness={0.45}
              emissive={highlightEmissive}
              emissiveIntensity={highlightIntensity}
            />
          </mesh>
        )}
        {/* Flanged Hex Washer Head */}
        <mesh position={[0, washerH + headH / 2, 0]}>
          <cylinderGeometry args={[r * 1.75, r * 1.75, headH, 6]} />
          <meshStandardMaterial
            color="#F1F5F9"
            metalness={0.85}
            roughness={0.2}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
        {/* Tapered self-drilling screw shank */}
        <mesh position={[0, -len / 2, 0]}>
          <cylinderGeometry args={[r * 0.95, r * 0.4, len, 8]} />
          <meshStandardMaterial
            color="#94A3B8"
            metalness={0.8}
            roughness={0.28}
            emissive={highlightEmissive}
            emissiveIntensity={highlightIntensity}
          />
        </mesh>
      </group>
    );
  }

  if (fd.kind === "weld_bead") {
    return (
      <mesh rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[r * 0.9, r * 0.9, len, 8]} />
        <meshStandardMaterial
          color="#EF4444"
          metalness={0.65}
          roughness={0.35}
          emissive={highlightEmissive}
          emissiveIntensity={Math.max(0.2, highlightIntensity)}
        />
      </mesh>
    );
  }

  // Fallback dowel / wood screw cylinder
  return (
    <mesh>
      <cylinderGeometry args={[r, r, len, 8]} />
      <meshStandardMaterial
        color={JOINT_COLORS[connection.jointType] ?? "#EA580C"}
        metalness={0.4}
        roughness={0.35}
        emissive={highlightEmissive}
        emissiveIntensity={highlightIntensity}
      />
    </mesh>
  );
});

function JoineryMarkers({
  blueprint,
  explodeFactor,
  activeStep,
  selectedConnectionId,
  onSelectConnection,
}: JoineryMarkersProps) {
  const partMap = useMemo(
    () => new Map(blueprint.parts.map((p) => [p.id, p])),
    [blueprint.parts]
  );

  const maxSpanMeters =
    Math.max(
      blueprint.metadata.overallWidthMm,
      blueprint.metadata.overallDepthMm,
      blueprint.metadata.overallHeightMm
    ) / 1000;
  const sphereRadius = Math.max(0.0025, Math.min(0.026, maxSpanMeters * 0.008));

  return (
    <group>
      {blueprint.connections.map((conn) => {
        const pA = partMap.get(conn.partAId);
        const pB = partMap.get(conn.partBId);
        if (
          activeStep !== null &&
          pA &&
          pB &&
          (pA.assemblyStep > activeStep || pB.assemblyStep > activeStep)
        ) {
          return null;
        }
        const color = JOINT_COLORS[conn.jointType] ?? "#EA580C";
        const refPart = pA ?? pB;
        const isConnSelected = selectedConnectionId === conn.id;

        const quat = new THREE.Quaternion();
        if (conn.fastenerDetail?.axis) {
          const v = new THREE.Vector3(...conn.fastenerDetail.axis);
          if (v.lengthSq() > 1e-6) {
            quat.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
          }
        }

        return conn.anchorPoints.map((pt, idx) => {
          let offset: [number, number, number] = [0, 0, 0];
          if (refPart && explodeFactor > 0.001) {
            const exploded = computeExplodedPositionMeters(
              refPart,
              blueprint,
              explodeFactor
            );
            offset = [
              exploded[0] - refPart.position[0] / 1000,
              exploded[1] - refPart.position[1] / 1000,
              exploded[2] - refPart.position[2] / 1000,
            ];
          }
          const worldPos: [number, number, number] = [
            pt[0] / 1000 + offset[0],
            pt[1] / 1000 + offset[1],
            pt[2] / 1000 + offset[2],
          ];

          if (conn.fastenerDetail) {
            return (
              <group
                key={`${conn.id}-${idx}`}
                position={worldPos}
                quaternion={quat}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectConnection({
                    connection: conn,
                    anchorPoint: pt,
                    anchorIndex: idx,
                  });
                }}
                onPointerOver={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = "pointer";
                }}
                onPointerOut={(e) => {
                  e.stopPropagation();
                  document.body.style.cursor = "auto";
                }}
              >
                <FastenerAssemblyMesh
                  connection={conn}
                  isSelected={isConnSelected}
                />
              </group>
            );
          }

          return (
            <mesh
              key={`${conn.id}-${idx}`}
              position={worldPos}
              onClick={(e) => {
                e.stopPropagation();
                onSelectConnection({
                  connection: conn,
                  anchorPoint: pt,
                  anchorIndex: idx,
                });
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = "pointer";
              }}
              onPointerOut={(e) => {
                e.stopPropagation();
                document.body.style.cursor = "auto";
              }}
            >
              <sphereGeometry args={[sphereRadius, 14, 14]} />
              <meshStandardMaterial
                color={color}
                emissive={isConnSelected ? "#F59E0B" : color}
                emissiveIntensity={isConnSelected ? 0.85 : 0.45}
                roughness={0.3}
              />
            </mesh>
          );
        });
      })}
    </group>
  );
}

function DimensionSprite({
  position,
  label,
  spriteScale,
}: {
  position: [number, number, number];
  label: string;
  spriteScale: [number, number, number];
}) {
  const texture = useMemo(() => getDimensionBadgeTexture(label), [label]);
  return (
    <sprite position={position} scale={spriteScale} renderOrder={10}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

function DimensionOverlay({ blueprint }: { blueprint: FurnitureBlueprint }) {
  const W = blueprint.metadata.overallWidthMm / 1000;
  const D = blueprint.metadata.overallDepthMm / 1000;
  const H = blueprint.metadata.overallHeightMm / 1000;
  const unit = blueprint.metadata.units;
  const maxSpan = Math.max(W, D, H);

  const pad = Math.max(0.025, Math.min(0.65, maxSpan * 0.08));
  const tick = Math.max(0.008, pad * 0.24);
  const spriteW = Math.max(0.085, Math.min(1.6, maxSpan * 0.26));
  const spriteH = spriteW * 0.224;
  const spriteScale: [number, number, number] = [spriteW, spriteH, 1];
  const labelGap = Math.max(0.02, pad * 0.72);
  const floorY = Math.max(0.002, maxSpan * 0.004);
  const lineColor = "#78716C";

  return (
    <group>
      {/* Width line along front floor */}
      <Line
        points={[
          [-W / 2, floorY, D / 2 + pad],
          [W / 2, floorY, D / 2 + pad],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <Line
        points={[
          [-W / 2, floorY, D / 2 + pad - tick],
          [-W / 2, floorY, D / 2 + pad + tick],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <Line
        points={[
          [W / 2, floorY, D / 2 + pad - tick],
          [W / 2, floorY, D / 2 + pad + tick],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <DimensionSprite
        position={[0, floorY + spriteH * 0.6, D / 2 + pad + labelGap]}
        label={`W ${formatDim(blueprint.metadata.overallWidthMm, unit)}`}
        spriteScale={spriteScale}
      />

      {/* Depth line along right floor */}
      <Line
        points={[
          [W / 2 + pad, floorY, -D / 2],
          [W / 2 + pad, floorY, D / 2],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <DimensionSprite
        position={[W / 2 + pad + spriteW * 0.45, floorY + spriteH * 0.6, 0]}
        label={`D ${formatDim(blueprint.metadata.overallDepthMm, unit)}`}
        spriteScale={spriteScale}
      />

      {/* Height line on right rear corner */}
      <Line
        points={[
          [W / 2 + pad, 0, -D / 2],
          [W / 2 + pad, H, -D / 2],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <DimensionSprite
        position={[
          W / 2 + pad + spriteW * 0.5,
          Math.max(spriteH, H / 2),
          -D / 2,
        ]}
        label={`H ${formatDim(blueprint.metadata.overallHeightMm, unit)}`}
        spriteScale={spriteScale}
      />
    </group>
  );
}

interface FocusRequest {
  pointMm: Vec3;
  viewSpanMm: number;
  seq: number;
}

interface SceneControllerProps {
  blueprint: FurnitureBlueprint;
  blueprintKey: string;
  cameraRequest: { preset: CameraPreset; seq: number } | null;
  focusRequest: FocusRequest | null;
  onRegisterActions?: (actions: ViewportActions) => void;
  onTriggerPreset: (preset: CameraPreset) => void;
  onTriggerFocus: (pointMm: Vec3, viewSpanMm?: number) => void;
}

function SceneController({
  blueprint,
  blueprintKey,
  cameraRequest,
  focusRequest,
  onRegisterActions,
  onTriggerPreset,
  onTriggerFocus,
}: SceneControllerProps) {
  const { gl, camera, scene } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const maxSpanMeters =
    Math.max(
      blueprint.metadata.overallWidthMm,
      blueprint.metadata.overallDepthMm,
      blueprint.metadata.overallHeightMm
    ) / 1000;
  const dist = Math.max(0.32, maxSpanMeters * 1.55);
  const targetY = blueprint.metadata.overallHeightMm / 2000;

  useEffect(() => {
    onRegisterActions?.({
      captureSnapshot: () => {
        try {
          gl.render(scene, camera);
          return gl.domElement.toDataURL("image/png");
        } catch {
          return null;
        }
      },
      setCameraPreset: (preset: CameraPreset) => {
        onTriggerPreset(preset);
      },
      focusPoint: (pointMm: Vec3, viewSpanMm?: number) => {
        onTriggerFocus(pointMm, viewSpanMm);
      },
    });
  }, [gl, scene, camera, onRegisterActions, onTriggerPreset, onTriggerFocus]);

  const applyCameraPreset = useCallback(
    (preset: CameraPreset) => {
      const ctrl = controlsRef.current;
      if (preset === "iso") {
        camera.position.set(dist * 0.85, targetY + dist * 0.55, dist * 0.95);
      } else if (preset === "front") {
        camera.position.set(0, targetY + dist * 0.06, dist * 1.15);
      } else if (preset === "side") {
        camera.position.set(dist * 1.15, targetY + dist * 0.06, 0);
      } else if (preset === "top") {
        camera.position.set(0, targetY + dist * 1.35, 0.01);
      }

      if (ctrl) {
        ctrl.target.set(0, targetY, 0);
        ctrl.update();
      } else {
        camera.lookAt(0, targetY, 0);
      }
    },
    [camera, dist, targetY]
  );

  // Reset to isometric framing whenever the active blueprint changes
  useEffect(() => {
    applyCameraPreset("iso");
  }, [blueprintKey, applyCameraPreset]);

  // Apply explicit user camera preset button clicks
  useEffect(() => {
    if (!cameraRequest) return;
    applyCameraPreset(cameraRequest.preset);
  }, [cameraRequest, applyCameraPreset]);

  // Focus closely onto a specific 3D fastener/joint anchor point
  useEffect(() => {
    if (!focusRequest) return;
    const ctrl = controlsRef.current;
    const tx = focusRequest.pointMm[0] / 1000;
    const ty = focusRequest.pointMm[1] / 1000;
    const tz = focusRequest.pointMm[2] / 1000;
    const offset = Math.max(0.18, focusRequest.viewSpanMm / 1000);
    // Aim from outward diagonal toward the center/origin so plates/flanges stay facing camera
    const dirX = tx >= 0 ? 1 : -1;
    const dirZ = tz >= 0 ? 1 : -1;
    camera.position.set(
      tx + dirX * offset * 0.72,
      Math.max(0.06, ty + offset * 0.45),
      tz + dirZ * offset * 0.86
    );
    if (ctrl) {
      ctrl.target.set(tx, ty, tz);
      ctrl.update();
    } else {
      camera.lookAt(tx, ty, tz);
    }
  }, [focusRequest, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[0, targetY, 0]}
      enableDamping
      dampingFactor={0.08}
      minDistance={Math.max(0.04, Math.min(0.18, maxSpanMeters * 0.03))}
      maxDistance={Math.max(9, maxSpanMeters * 6)}
      maxPolarAngle={Math.PI / 2 - 0.02}
    />
  );
}

export default function Viewport3D({
  blueprint,
  validation,
  selectedPartId,
  onSelectPart,
  explodeFactor,
  activeStep,
  xrayMode,
  showJoinery,
  showDimensions,
  showEdgeBanding,
  isVisible = true,
  onToggleXray,
  onToggleJoinery,
  onToggleDimensions,
  onToggleEdgeBanding,
  onExplodeChange,
  onRegisterActions,
}: Viewport3DProps) {
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [selectedJoint, setSelectedJoint] = useState<SelectedJointInfo | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [canvasRetryKey, setCanvasRetryKey] = useState(0);
  const [cameraRequest, setCameraRequest] = useState<{
    preset: CameraPreset;
    seq: number;
  } | null>(null);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const blueprintKey = `${blueprint.metadata.name}-${blueprint.metadata.overallWidthMm}-${blueprint.metadata.overallDepthMm}-${blueprint.metadata.overallHeightMm}`;

  const maxSpanMeters =
    Math.max(
      blueprint.metadata.overallWidthMm,
      blueprint.metadata.overallDepthMm,
      blueprint.metadata.overallHeightMm
    ) / 1000;

  const isMini = maxSpanMeters < 0.5;
  const isArch = maxSpanMeters > 3;
  const gridSize = isMini ? 1.6 : isArch ? Math.ceil(maxSpanMeters * 2.2) : 8;
  const gridCell = isMini ? 0.02 : isArch ? 0.5 : 0.1;
  const gridSection = isMini ? 0.1 : isArch ? 2.0 : 0.5;
  const gridFade = isMini ? 1.8 : isArch ? gridSize * 0.9 : 7;
  const lightSpan = Math.max(1.5, maxSpanMeters * 1.15);

  const materialMap = useMemo(
    () => new Map(blueprint.materials.map((m) => [m.id, m])),
    [blueprint.materials]
  );

  const severityByPart = useMemo(() => {
    const map = new Map<string, "error" | "warning">();
    for (const issue of validation.issues) {
      if (issue.severity !== "error" && issue.severity !== "warning") continue;
      for (const pid of issue.partIds) {
        const cur = map.get(pid);
        if (cur === "error") continue;
        map.set(pid, issue.severity);
      }
    }
    return map;
  }, [validation.issues]);

  const visibleParts = useMemo(() => {
    if (activeStep === null) return blueprint.parts;
    return blueprint.parts.filter((p) => p.assemblyStep <= activeStep);
  }, [blueprint.parts, activeStep]);

  const hoveredPart = useMemo(
    () => blueprint.parts.find((p) => p.id === hoveredPartId) ?? null,
    [blueprint.parts, hoveredPartId]
  );

  const triggerPreset = useCallback((preset: CameraPreset) => {
    setCameraRequest((prev) => ({ preset, seq: (prev?.seq ?? 0) + 1 }));
  }, []);

  const triggerFocus = useCallback((pointMm: Vec3, viewSpanMm?: number) => {
    setFocusRequest((prev) => ({
      pointMm,
      viewSpanMm: viewSpanMm ?? 420,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  // Clear joint HUD if active blueprint no longer contains that connection ID
  const activeSelectedJoint = useMemo(() => {
    if (!selectedJoint) return null;
    const freshConn = blueprint.connections.find(
      (c) => c.id === selectedJoint.connection.id
    );
    if (!freshConn) return null;
    return {
      ...selectedJoint,
      connection: freshConn,
    };
  }, [selectedJoint, blueprint.connections]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-gradient-to-b from-[#ECE8DF] via-[#F2EFE8] to-[#E6E0D4]">
      <ViewportErrorBoundary
        key={canvasRetryKey}
        onRetry={() => {
          clearProceduralTextureCache();
          setContextLost(false);
          setCanvasRetryKey((k) => k + 1);
        }}
      >
        <Canvas
          key={canvasRetryKey}
          shadows
          frameloop={isVisible ? "always" : "never"}
          dpr={[1, 1.5]}
          camera={{ position: [1.5, 1.25, 1.75], fov: 42, near: 0.005, far: 250 }}
          gl={{ preserveDrawingBuffer: true, antialias: true }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener(
              "webglcontextlost",
              (ev) => {
                ev.preventDefault();
                clearProceduralTextureCache();
                setContextLost(true);
              },
              false
            );
            gl.domElement.addEventListener(
              "webglcontextrestored",
              () => {
                clearProceduralTextureCache();
                setContextLost(false);
              },
              false
            );
          }}
          onPointerMissed={() => {
            onSelectPart(null);
            setSelectedJoint(null);
          }}
        >
          <color attach="background" args={["#EFECE5"]} />
          <ambientLight intensity={0.62} />
          <hemisphereLight args={["#FFFDF8", "#C8BFB0", 0.55]} />
          <directionalLight
            position={[lightSpan * 1.4, lightSpan * 2.2, lightSpan * 1.6]}
            intensity={1.15}
            castShadow
            shadow-mapSize={[512, 512]}
            shadow-bias={-0.0004}
            shadow-normalBias={Math.max(0.015, maxSpanMeters * 0.006)}
            shadow-camera-near={0.1}
            shadow-camera-left={-lightSpan}
            shadow-camera-right={lightSpan}
            shadow-camera-top={lightSpan * 1.25}
            shadow-camera-bottom={-lightSpan * 0.6}
            shadow-camera-far={Math.max(25, maxSpanMeters * 7)}
          />
          <directionalLight
            position={[-lightSpan * 1.2, lightSpan * 1.1, -lightSpan * 1.1]}
            intensity={0.42}
          />

          {/* Scale-adaptive architectural drafting grid */}
          <Grid
            position={[0, 0.001, 0]}
            args={[gridSize, gridSize]}
            cellSize={gridCell}
            cellThickness={0.6}
            cellColor="#D7D0C3"
            sectionSize={gridSection}
            sectionThickness={1}
            sectionColor="#BFB6A6"
            fadeDistance={gridFade}
            fadeStrength={1.2}
          />

          <ContactShadows
            key={`${blueprintKey}-${activeStep ?? "all"}-${Math.round(explodeFactor * 5)}`}
            position={[0, 0.002, 0]}
            frames={1}
            resolution={256}
            opacity={0.32}
            scale={Math.max(1.2, maxSpanMeters * 2.2)}
            blur={2.2}
            far={Math.max(1.2, maxSpanMeters * 1.8)}
            color="#292524"
          />

          {/* Structural / Craft / Furniture Parts */}
          <group>
            {visibleParts.map((part) => (
              <BoardMesh
                key={part.id}
                part={part}
                material={materialMap.get(part.materialId)}
                blueprint={blueprint}
                explodeFactor={explodeFactor}
                isSelected={selectedPartId === part.id}
                isHovered={hoveredPartId === part.id}
                isCurrentStepHighlight={
                  activeStep !== null && part.assemblyStep === activeStep
                }
                issueSeverity={severityByPart.get(part.id) ?? null}
                xrayMode={xrayMode}
                showEdgeBanding={showEdgeBanding}
                onSelect={() => {
                  setSelectedJoint(null);
                  onSelectPart(part.id);
                }}
                onHoverChange={(h) => setHoveredPartId(h ? part.id : null)}
              />
            ))}
          </group>

          {/* Detailed 3D Fasteners & Joinery Anchors */}
          {showJoinery && (
            <JoineryMarkers
              blueprint={blueprint}
              explodeFactor={explodeFactor}
              activeStep={activeStep}
              selectedConnectionId={activeSelectedJoint?.connection.id ?? null}
              onSelectConnection={(info) => setSelectedJoint(info)}
            />
          )}

          {/* Dimension Callouts */}
          {showDimensions && <DimensionOverlay blueprint={blueprint} />}

          <SceneController
            blueprint={blueprint}
            blueprintKey={blueprintKey}
            cameraRequest={cameraRequest}
            focusRequest={focusRequest}
            onRegisterActions={onRegisterActions}
            onTriggerPreset={triggerPreset}
            onTriggerFocus={triggerFocus}
          />
        </Canvas>
      </ViewportErrorBoundary>

      {contextLost && (
        <div className="no-print absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#EFECE5]/95 p-6 text-center backdrop-blur-xs">
          <AlertTriangle className="h-7 w-7 text-[#B45309]" />
          <p className="mt-2 text-sm font-semibold text-[#1C1917]">
            3D WebGL Context Lost
          </p>
          <p className="mt-1 max-w-sm text-xs text-[#57534E]">
            The browser reset the graphics pipeline. Restore to resume 3D preview.
          </p>
          <button
            type="button"
            onClick={() => {
              clearProceduralTextureCache();
              setContextLost(false);
              setCanvasRetryKey((k) => k + 1);
            }}
            className="mt-3 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#B45309]"
          >
            Restore 3D Viewport
          </button>
        </div>
      )}

      {/* Top-Left Camera Preset Bar */}
      <div className="no-print absolute left-3 top-3 flex items-center gap-1 rounded-lg border border-[#E4DFD5] bg-white/92 p-1 shadow-sm backdrop-blur-sm">
        <span className="px-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
          <Camera className="h-3 w-3" /> View
        </span>
        {(
          [
            ["iso", "Iso"],
            ["front", "Front"],
            ["side", "Side"],
            ["top", "Top"],
          ] as Array<[CameraPreset, string]>
        ).map(([preset, label]) => (
          <button
            key={preset}
            id={`camera-preset-${preset}`}
            type="button"
            onClick={() => triggerPreset(preset)}
            className="rounded px-2 py-1 text-xs font-medium text-[#44403C] transition hover:bg-[#F5F2EB] hover:text-[#1C1917]"
          >
            {label}
          </button>
        ))}
        <button
          id="camera-preset-reset"
          type="button"
          onClick={() => triggerPreset("iso")}
          title="Reset camera"
          className="rounded p-1 text-[#57534E] transition hover:bg-[#F5F2EB] hover:text-[#1C1917]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Bottom Floating Studio Control Dock */}
      <div className="no-print absolute bottom-3 left-1/2 -translate-x-1/2 flex max-w-[calc(100%-24px)] flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-xl border border-[#E4DFD5] bg-white/95 px-2.5 py-1.5 shadow-md backdrop-blur-sm">
        <div className="flex shrink-0 items-center gap-1.5 pr-2 border-r border-[#E4DFD5]">
          <Maximize2 className="h-3.5 w-3.5 text-[#B45309]" />
          <label
            htmlFor="explode-slider"
            className="text-xs font-medium text-[#44403C] whitespace-nowrap"
          >
            Explode
          </label>
          <input
            id="explode-slider"
            type="range"
            min={0}
            max={100}
            value={Math.round(explodeFactor * 100)}
            onChange={(e) => onExplodeChange(Number(e.target.value) / 100)}
            className="h-1.5 w-20 accent-[#B45309] cursor-pointer"
          />
          <span className="w-8 text-right font-mono text-[11px] text-[#57534E]">
            {Math.round(explodeFactor * 100)}%
          </span>
        </div>

        <button
          id="toggle-xray-btn"
          type="button"
          onClick={onToggleXray}
          className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            xrayMode
              ? "bg-[#1C1917] text-[#FFFFFF]"
              : "text-[#44403C] hover:bg-[#F5F2EB]"
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          X-Ray
        </button>

        <button
          id="toggle-joinery-btn"
          type="button"
          onClick={onToggleJoinery}
          className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showJoinery
              ? "bg-[#B45309] text-[#FFFFFF]"
              : "text-[#44403C] hover:bg-[#F5F2EB]"
          }`}
        >
          <Wrench className="h-3.5 w-3.5" />
          Joinery
        </button>

        <button
          id="toggle-dimensions-btn"
          type="button"
          onClick={onToggleDimensions}
          className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showDimensions
              ? "bg-[#1C1917] text-[#FFFFFF]"
              : "text-[#44403C] hover:bg-[#F5F2EB]"
          }`}
        >
          <Ruler className="h-3.5 w-3.5" />
          Dims
        </button>

        <button
          id="toggle-edgebanding-btn"
          type="button"
          onClick={onToggleEdgeBanding}
          className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
            showEdgeBanding
              ? "bg-[#D97706] text-[#FFFFFF]"
              : "text-[#44403C] hover:bg-[#F5F2EB]"
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          Edge Banding
        </button>
      </div>

      {/* Hover HUD Pill */}
      {hoveredPart && !activeSelectedJoint && (
        <div className="no-print pointer-events-none absolute left-3 bottom-16 rounded-lg border border-[#E4DFD5] bg-white/95 px-3 py-2 shadow-sm backdrop-blur-sm">
          <div className="flex items-center gap-2">
            <Scan className="h-3.5 w-3.5 text-[#B45309]" />
            <span className="text-xs font-semibold text-[#1C1917]">
              {hoveredPart.label}
            </span>
            <span className="rounded bg-[#FAF8F4] px-1.5 py-0.5 font-mono text-[10px] text-[#57534E] border border-[#E4DFD5]">
              Step {hoveredPart.assemblyStep}
            </span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#57534E]">
            {formatDim(hoveredPart.lengthMm, blueprint.metadata.units)} ×{" "}
            {formatDim(hoveredPart.widthMm, blueprint.metadata.units)} ×{" "}
            {formatDim(hoveredPart.thicknessMm, blueprint.metadata.units)} ·{" "}
            {materialMap.get(hoveredPart.materialId)?.name ?? hoveredPart.materialId}
          </div>
        </div>
      )}

      {/* Selected Fastener / Joint Inspector HUD */}
      {activeSelectedJoint && (
        <div
          id="joint-inspector-hud"
          className="no-print absolute left-3 bottom-16 max-w-sm rounded-xl border border-[#D6CFC2] bg-white/96 p-3 shadow-lg backdrop-blur-sm"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    JOINT_COLORS[activeSelectedJoint.connection.jointType] ??
                    "#B45309",
                }}
              />
              <span className="text-xs font-bold uppercase tracking-wide text-[#1C1917]">
                {activeSelectedJoint.connection.jointType.replace(/_/g, " ")}
              </span>
              <span className="rounded bg-[#FAF8F4] border border-[#E4DFD5] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#57534E]">
                ×{activeSelectedJoint.connection.quantity}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedJoint(null)}
              className="rounded p-0.5 text-[#78716C] hover:bg-[#F5F2EB] hover:text-[#1C1917]"
              title="Close joint inspector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1 text-xs font-medium text-[#292524]">
            {activeSelectedJoint.connection.fastenerSpec}
          </p>
          {activeSelectedJoint.connection.fastenerDetail && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#57534E]">
              <span className="rounded bg-[#FAF8F4] border border-[#E4DFD5] px-1.5 py-0.5">
                Ø{activeSelectedJoint.connection.fastenerDetail.diameterMm}×
                {activeSelectedJoint.connection.fastenerDetail.lengthMm}mm
              </span>
              {activeSelectedJoint.connection.fastenerDetail.grade && (
                <span className="rounded bg-[#FEF3C7] border border-[#F59E0B]/40 px-1.5 py-0.5 text-[#92400E] font-semibold">
                  {activeSelectedJoint.connection.fastenerDetail.grade}
                </span>
              )}
              {activeSelectedJoint.connection.fastenerDetail.includeNut && (
                <span className="rounded bg-[#ECFDF5] border border-[#A7F3D0] px-1.5 py-0.5 text-[#065F46]">
                  Hex Nut
                </span>
              )}
              {activeSelectedJoint.connection.fastenerDetail.includeWasher && (
                <span className="rounded bg-[#EFF6FF] border border-[#BFDBFE] px-1.5 py-0.5 text-[#1E40AF]">
                  Washer
                </span>
              )}
            </div>
          )}
          <p className="mt-1.5 text-[11px] leading-snug text-[#57534E]">
            {activeSelectedJoint.connection.notes}
          </p>
          <div className="mt-2 flex items-center justify-between gap-2 pt-1.5 border-t border-[#E4DFD5]">
            <span className="font-mono text-[10px] text-[#78716C]">
              [{activeSelectedJoint.anchorPoint.map((v) => Math.round(v)).join(", ")}] mm
            </span>
            <button
              id="zoom-to-joint-btn"
              type="button"
              onClick={() =>
                triggerFocus(
                  activeSelectedJoint.anchorPoint,
                  Math.max(
                    320,
                    (activeSelectedJoint.connection.fastenerDetail?.diameterMm ?? 16) * 22
                  )
                )
              }
              className="inline-flex items-center gap-1 rounded-md bg-[#1C1917] px-2 py-1 text-[11px] font-semibold text-white transition hover:bg-[#B45309]"
            >
              <Focus className="h-3 w-3" />
              Zoom to Joint
            </button>
          </div>
        </div>
      )}

      {/* Joinery Legend when Joinery Markers are visible */}
      {showJoinery && blueprint.connections.length > 0 && (
        <div className="no-print pointer-events-none absolute right-3 bottom-16 rounded-lg border border-[#E4DFD5] bg-white/92 px-2.5 py-2 shadow-sm backdrop-blur-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
            Connection Points
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {(
              Array.from(
                new Set(blueprint.connections.map((c) => c.jointType))
              ) as JointType[]
            ).map((jt) => (
              <div
                key={jt}
                className="flex items-center gap-1.5 text-[11px] text-[#44403C]"
              >
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: JOINT_COLORS[jt] }}
                />
                <span className="capitalize">{jt.replace(/_/g, " ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
