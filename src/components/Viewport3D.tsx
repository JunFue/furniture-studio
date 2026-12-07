"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  Camera,
  Eye,
  Layers,
  Maximize2,
  RotateCcw,
  Ruler,
  Scan,
  Wrench,
} from "lucide-react";
import {
  getDimensionBadgeTexture,
  getProceduralMaterialTexture,
} from "@/lib/woodTextures";
import {
  formatDim,
  type FurnitureBlueprint,
  type JointType,
  type Material,
  type Part,
  type ValidationResult,
} from "@/types/furniture";

export type CameraPreset = "iso" | "front" | "side" | "top";

export interface ViewportActions {
  captureSnapshot: () => string | null;
  setCameraPreset: (preset: CameraPreset) => void;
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
  onToggleXray: () => void;
  onToggleJoinery: () => void;
  onToggleDimensions: () => void;
  onToggleEdgeBanding: () => void;
  onExplodeChange: (val: number) => void;
  onRegisterActions?: (actions: ViewportActions) => void;
}

const JOINT_COLORS: Record<JointType, string> = {
  pocket_screw: "#EA580C",
  wood_dowel: "#15803D",
  butt_screw: "#2563EB",
  l_bracket: "#52525B",
  dado: "#D97706",
  cam_lock: "#0D9488",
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

  const centerY = blueprint.metadata.overallHeightMm / 2000;
  let dx = bx * 0.55;
  let dy = (by - centerY) * 0.45;
  let dz = bz * 0.55;

  const role = part.role.toLowerCase();
  if (role.includes("back")) dz -= 0.18;
  if (role.includes("top")) dy += 0.14;
  if (role.includes("bottom")) dy -= 0.06;
  if (role.includes("left")) dx -= 0.14;
  if (role.includes("right")) dx += 0.14;
  if (role.includes("shelf")) dz += 0.12;
  if (role.includes("leg")) dy -= 0.1;

  // Ensure parts don't drop below floor when exploded
  const halfH = part.thicknessMm / 2000;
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

function BoardMesh({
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

  const pos = computeExplodedPositionMeters(part, blueprint, explodeFactor);

  const texture = useMemo(() => {
    const color = material?.colorHex ?? "#DEC29B";
    const isWood = material?.woodGrain ?? true;
    const rotate90 = part.grainDirection === "width";
    return getProceduralMaterialTexture(color, isWood, rotate90);
  }, [material?.colorHex, material?.woodGrain, part.grainDirection]);

  const edgeColor = useMemo(() => {
    if (issueSeverity === "error") return "#DC2626";
    if (isSelected) return "#B45309";
    if (issueSeverity === "warning") return "#D97706";
    if (isCurrentStepHighlight) return "#0284C7";
    if (isHovered) return "#78350F";
    return "#3E362E";
  }, [issueSeverity, isSelected, isCurrentStepHighlight, isHovered]);

  const isMetal = material?.type === "metal_tube";

  // Edge banding line coordinates in local box space (X=L, Y=T, Z=W)
  const edgeBandingSegments = useMemo(() => {
    if (!showEdgeBanding) return [];
    const segs: Array<[[number, number, number], [number, number, number]]> = [];
    const hx = L / 2 + 0.001;
    const hy = T / 2 + 0.001;
    const hz = W / 2 + 0.001;

    // "top" edge corresponds to +Z front visible edge; "bottom" to -Z; "left" to -X; "right" to +X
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
  }, [L, T, W, part.edgeBanding, showEdgeBanding]);

  return (
    <group position={pos} rotation={part.rotation}>
      <mesh
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onHoverChange(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          onHoverChange(false);
          document.body.style.cursor = "auto";
        }}
      >
        <boxGeometry args={[L, T, W]} />
        <meshStandardMaterial
          map={xrayMode ? null : texture}
          color={
            xrayMode
              ? isSelected
                ? "#F59E0B"
                : "#9CA3AF"
              : isSelected
              ? "#FDE68A"
              : "#FFFFFF"
          }
          roughness={isMetal ? 0.35 : 0.72}
          metalness={isMetal ? 0.65 : 0.04}
          transparent={xrayMode}
          opacity={xrayMode ? 0.25 : 1}
          emissive={
            issueSeverity === "error"
              ? "#991B1B"
              : isSelected
              ? "#B45309"
              : isHovered
              ? "#78350F"
              : "#000000"
          }
          emissiveIntensity={
            issueSeverity === "error" ? 0.22 : isSelected ? 0.16 : isHovered ? 0.08 : 0
          }
        />
        <Edges
          threshold={15}
          color={edgeColor}
          lineWidth={isSelected || issueSeverity === "error" ? 2 : 1}
        />
      </mesh>

      {edgeBandingSegments.map((pts, idx) => (
        <Line
          key={idx}
          points={pts}
          color="#D97706"
          lineWidth={3}
        />
      ))}
    </group>
  );
}

interface JoineryMarkersProps {
  blueprint: FurnitureBlueprint;
  explodeFactor: number;
  activeStep: number | null;
}

function JoineryMarkers({
  blueprint,
  explodeFactor,
  activeStep,
}: JoineryMarkersProps) {
  const partMap = useMemo(
    () => new Map(blueprint.parts.map((p) => [p.id, p])),
    [blueprint.parts]
  );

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
          return (
            <mesh
              key={`${conn.id}-${idx}`}
              position={[
                pt[0] / 1000 + offset[0],
                pt[1] / 1000 + offset[1],
                pt[2] / 1000 + offset[2],
              ]}
            >
              <sphereGeometry args={[0.011, 14, 14]} />
              <meshStandardMaterial
                color={color}
                emissive={color}
                emissiveIntensity={0.45}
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
}: {
  position: [number, number, number];
  label: string;
}) {
  const texture = useMemo(() => getDimensionBadgeTexture(label), [label]);
  return (
    <sprite position={position} scale={[0.34, 0.076, 1]} renderOrder={10}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

function DimensionOverlay({ blueprint }: { blueprint: FurnitureBlueprint }) {
  const W = blueprint.metadata.overallWidthMm / 1000;
  const D = blueprint.metadata.overallDepthMm / 1000;
  const H = blueprint.metadata.overallHeightMm / 1000;
  const unit = blueprint.metadata.units;

  const pad = 0.09;
  const lineColor = "#78716C";

  return (
    <group>
      {/* Width line along front floor */}
      <Line
        points={[
          [-W / 2, 0.005, D / 2 + pad],
          [W / 2, 0.005, D / 2 + pad],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <Line
        points={[
          [-W / 2, 0.005, D / 2 + pad - 0.02],
          [-W / 2, 0.005, D / 2 + pad + 0.02],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <Line
        points={[
          [W / 2, 0.005, D / 2 + pad - 0.02],
          [W / 2, 0.005, D / 2 + pad + 0.02],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <DimensionSprite
        position={[0, 0.045, D / 2 + pad + 0.06]}
        label={`W ${formatDim(blueprint.metadata.overallWidthMm, unit)}`}
      />

      {/* Depth line along right floor */}
      <Line
        points={[
          [W / 2 + pad, 0.005, -D / 2],
          [W / 2 + pad, 0.005, D / 2],
        ]}
        color={lineColor}
        lineWidth={1.5}
      />
      <DimensionSprite
        position={[W / 2 + pad + 0.14, 0.045, 0]}
        label={`D ${formatDim(blueprint.metadata.overallDepthMm, unit)}`}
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
        position={[W / 2 + pad + 0.16, Math.max(0.12, H / 2), -D / 2]}
        label={`H ${formatDim(blueprint.metadata.overallHeightMm, unit)}`}
      />
    </group>
  );
}

interface SceneControllerProps {
  blueprint: FurnitureBlueprint;
  blueprintKey: string;
  cameraRequest: { preset: CameraPreset; seq: number } | null;
  onRegisterActions?: (actions: ViewportActions) => void;
  onTriggerPreset: (preset: CameraPreset) => void;
}

function SceneController({
  blueprint,
  blueprintKey,
  cameraRequest,
  onRegisterActions,
  onTriggerPreset,
}: SceneControllerProps) {
  const { gl, camera, scene } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const maxSpanMeters = Math.max(
    blueprint.metadata.overallWidthMm,
    blueprint.metadata.overallDepthMm,
    blueprint.metadata.overallHeightMm
  ) / 1000;
  const dist = Math.max(1.25, maxSpanMeters * 1.55);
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
    });
  }, [gl, scene, camera, onRegisterActions, onTriggerPreset]);

  const applyCameraPreset = useCallback(
    (preset: CameraPreset) => {
      const ctrl = controlsRef.current;
      if (preset === "iso") {
        camera.position.set(dist * 0.85, targetY + dist * 0.55, dist * 0.95);
      } else if (preset === "front") {
        camera.position.set(0, targetY + 0.08, dist * 1.15);
      } else if (preset === "side") {
        camera.position.set(dist * 1.15, targetY + 0.08, 0);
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

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={[0, targetY, 0]}
      enableDamping
      dampingFactor={0.08}
      minDistance={0.35}
      maxDistance={9}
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
  onToggleXray,
  onToggleJoinery,
  onToggleDimensions,
  onToggleEdgeBanding,
  onExplodeChange,
  onRegisterActions,
}: Viewport3DProps) {
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [cameraRequest, setCameraRequest] = useState<{
    preset: CameraPreset;
    seq: number;
  } | null>(null);

  const blueprintKey = `${blueprint.metadata.name}-${blueprint.metadata.overallWidthMm}-${blueprint.metadata.overallHeightMm}`;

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

  return (
    <div className="relative h-full w-full overflow-hidden bg-gradient-to-b from-[#ECE8DF] via-[#F2EFE8] to-[#E6E0D4]">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [1.5, 1.25, 1.75], fov: 42, near: 0.05, far: 50 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onPointerMissed={() => onSelectPart(null)}
      >
        <color attach="background" args={["#EFECE5"]} />
        <ambientLight intensity={0.62} />
        <hemisphereLight args={["#FFFDF8", "#C8BFB0", 0.55]} />
        <directionalLight
          position={[3.5, 5.5, 4.2]}
          intensity={1.15}
          castShadow
          shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-2}
          shadow-camera-right={2}
          shadow-camera-top={2.5}
          shadow-camera-bottom={-1}
        />
        <directionalLight position={[-3, 2.5, -2.5]} intensity={0.42} />

        {/* Architectural drafting floor grid */}
        <Grid
          position={[0, 0.001, 0]}
          args={[8, 8]}
          cellSize={0.1}
          cellThickness={0.6}
          cellColor="#D7D0C3"
          sectionSize={0.5}
          sectionThickness={1}
          sectionColor="#BFB6A6"
          fadeDistance={7}
          fadeStrength={1.2}
        />

        <ContactShadows
          position={[0, 0.002, 0]}
          opacity={0.34}
          scale={5}
          blur={2.2}
          far={2.5}
          color="#292524"
        />

        {/* Furniture Boards */}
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
              onSelect={() => onSelectPart(part.id)}
              onHoverChange={(h) => setHoveredPartId(h ? part.id : null)}
            />
          ))}
        </group>

        {/* Joinery Markers */}
        {showJoinery && (
          <JoineryMarkers
            blueprint={blueprint}
            explodeFactor={explodeFactor}
            activeStep={activeStep}
          />
        )}

        {/* Dimension Callouts */}
        {showDimensions && <DimensionOverlay blueprint={blueprint} />}

        <SceneController
          blueprint={blueprint}
          blueprintKey={blueprintKey}
          cameraRequest={cameraRequest}
          onRegisterActions={onRegisterActions}
          onTriggerPreset={triggerPreset}
        />
      </Canvas>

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
      {hoveredPart && (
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

      {/* Joinery Legend when Joinery Markers are visible */}
      {showJoinery && blueprint.connections.length > 0 && (
        <div className="no-print pointer-events-none absolute right-3 bottom-16 rounded-lg border border-[#E4DFD5] bg-white/92 px-2.5 py-2 shadow-sm backdrop-blur-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#78716C] mb-1">
            Joinery Anchors
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {(
              Array.from(
                new Set(blueprint.connections.map((c) => c.jointType))
              ) as JointType[]
            ).map((jt) => (
              <div key={jt} className="flex items-center gap-1.5 text-[11px] text-[#44403C]">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: JOINT_COLORS[jt] }}
                />
                <span className="capitalize">{jt.replace("_", " ")}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
