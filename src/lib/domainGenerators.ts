import type {
  AssemblyStep,
  Connection,
  FurnitureBlueprint,
  Material,
  MaterialType,
  Part,
  Unit,
} from "@/types/furniture";

export interface DomainBuildOptions {
  widthMm?: number;
  depthMm?: number;
  heightMm?: number;
  thicknessMm?: number;
  units?: Unit;
  primaryColorHex?: string;
  secondaryColorHex?: string;
  title?: string;
  description?: string;
  inferredScaleNote?: string;
}

function choosePaperStock(
  maxPartL: number,
  maxPartW: number
): { stockLengthMm: number; stockWidthMm: number; label: string } {
  const maxDim = Math.max(maxPartL, maxPartW);
  const minDim = Math.min(maxPartL, maxPartW);
  if (maxDim <= 285 && minDim <= 200) {
    return { stockLengthMm: 297, stockWidthMm: 210, label: "A4" };
  }
  if (maxDim <= 408 && minDim <= 285) {
    return { stockLengthMm: 420, stockWidthMm: 297, label: "A3" };
  }
  if (maxDim <= 582 && minDim <= 408) {
    return { stockLengthMm: 594, stockWidthMm: 420, label: "A2" };
  }
  return { stockLengthMm: 841, stockWidthMm: 594, label: "A1" };
}

export function buildPaperCottageBlueprint(
  opts: DomainBuildOptions = {}
): FurnitureBlueprint {
  const W = Math.max(100, Math.min(700, Math.round(opts.widthMm ?? 178)));
  const D = Math.max(90, Math.min(550, Math.round(opts.depthMm ?? 140)));
  const H = Math.max(100, Math.min(500, Math.round(opts.heightMm ?? 168)));
  const T = Math.max(0.4, Math.min(3, Number((opts.thicknessMm ?? 1).toFixed(1))));

  const bodyW = Math.max(70, Math.round(W * 0.786));
  const bodyD = Math.max(60, Math.round(D * 0.786));
  const eaveX = Math.max(8, Math.round((W - bodyW) * 0.42));
  const eaveZ = Math.max(8, Math.round((D - bodyD) * 0.45));
  const roofD = bodyD + 2 * eaveZ;

  const gableH = Math.max(30, Math.round((H - T) * 0.455));
  const wallH = Math.max(40, Math.round(H - T - gableH - T * 1.5));

  const alpha = Math.atan2(gableH, bodyW / 2);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  const apexY = T + wallH + gableH;
  const xEave = -(bodyW / 2 + eaveX);
  const yEave = apexY - (gableH / (bodyW / 2)) * (bodyW / 2 + eaveX);
  const roofLen = Number(Math.hypot(Math.abs(xEave), apexY - yEave).toFixed(2));
  const roofCenterX = Number((xEave / 2 - (T / 2) * sinA).toFixed(2));
  const roofCenterY = Number(((apexY + yEave) / 2 + (T / 2) * cosA).toFixed(2));
  const peakY = Math.round(apexY + T * cosA);

  const maxL = Math.max(W, bodyW, roofLen, roofD);
  const maxW = Math.max(D, bodyD, wallH, gableH);
  const stock = choosePaperStock(maxL, maxW);

  const wallHex = opts.primaryColorHex ?? "#F4EDE0";
  const roofHex = opts.secondaryColorHex ?? "#C85A32";

  const materials: Material[] = [
    {
      id: "mat-card-cream",
      name: `${T}mm Cream Cardstock (${stock.label})`,
      type: "paper_sheet",
      thicknessMm: T,
      stockWidthMm: stock.stockWidthMm,
      stockLengthMm: stock.stockLengthMm,
      colorHex: wallHex,
      woodGrain: false,
      pricePerStockUnit: 1.8,
    },
    {
      id: "mat-card-roof",
      name: `${T}mm Terracotta Roof Cardstock (${stock.label})`,
      type: "paper_sheet",
      thicknessMm: T,
      stockWidthMm: stock.stockWidthMm,
      stockLengthMm: stock.stockLengthMm,
      colorHex: roofHex,
      woodGrain: false,
      pricePerStockUnit: 2.0,
    },
    {
      id: "mat-vellum-win",
      name: "0.5mm Translucent Vellum Window Film",
      type: "glass",
      thicknessMm: 0.5,
      stockWidthMm: stock.stockWidthMm,
      stockLengthMm: stock.stockLengthMm,
      colorHex: "#DBEAFE",
      woodGrain: false,
      pricePerStockUnit: 1.5,
    },
  ];

  const halfBW = bodyW / 2;
  const halfBD = bodyD / 2;
  const innerBW = bodyW - 2 * T;
  const wallCenterY = T + wallH / 2;
  const sillH = Number((wallH * 0.31).toFixed(2));
  const headerH = Number((wallH * 0.31).toFixed(2));
  const winH = Number((wallH - sillH - headerH).toFixed(2));
  const winW = Number((bodyD * 0.36).toFixed(2));
  const pierW = Number(((bodyD - winW) / 2).toFixed(2));
  const doorW = Number(Math.min(innerBW * 0.45, Math.max(22, bodyW * 0.23)).toFixed(2));
  const doorH = Number((wallH * 0.73).toFixed(2));
  const lintelH = Number((wallH - doorH).toFixed(2));
  const frontPierW = Number(((innerBW - doorW) / 2).toFixed(2));

  const parts: Part[] = [
    {
      id: "base-pad",
      label: "Cottage Footprint Base Mat",
      role: "base_pad",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: W,
      widthMm: D,
      thicknessMm: T,
      position: [0, T / 2, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    // Left Wall with recessed vellum window
    {
      id: "wall-left-sill",
      label: "Left Wall Lower Sill",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: sillH,
      widthMm: bodyD,
      thicknessMm: T,
      position: [-(halfBW - T / 2), T + sillH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-left-header",
      label: "Left Wall Upper Header",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: headerH,
      widthMm: bodyD,
      thicknessMm: T,
      position: [-(halfBW - T / 2), T + wallH - headerH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-left-pier-f",
      label: "Left Wall Front Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: winH,
      widthMm: pierW,
      thicknessMm: T,
      position: [-(halfBW - T / 2), T + sillH + winH / 2, halfBD - pierW / 2],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-left-pier-r",
      label: "Left Wall Rear Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: winH,
      widthMm: pierW,
      thicknessMm: T,
      position: [-(halfBW - T / 2), T + sillH + winH / 2, -(halfBD - pierW / 2)],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "win-left",
      label: "Left Vellum Window Pane",
      role: "window",
      materialId: "mat-vellum-win",
      shape: "box",
      lengthMm: winH,
      widthMm: winW,
      thicknessMm: 0.5,
      position: [-(halfBW - T / 2), T + sillH + winH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Right Wall with recessed vellum window
    {
      id: "wall-right-sill",
      label: "Right Wall Lower Sill",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: sillH,
      widthMm: bodyD,
      thicknessMm: T,
      position: [halfBW - T / 2, T + sillH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-right-header",
      label: "Right Wall Upper Header",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: headerH,
      widthMm: bodyD,
      thicknessMm: T,
      position: [halfBW - T / 2, T + wallH - headerH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-right-pier-f",
      label: "Right Wall Front Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: winH,
      widthMm: pierW,
      thicknessMm: T,
      position: [halfBW - T / 2, T + sillH + winH / 2, halfBD - pierW / 2],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-right-pier-r",
      label: "Right Wall Rear Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: winH,
      widthMm: pierW,
      thicknessMm: T,
      position: [halfBW - T / 2, T + sillH + winH / 2, -(halfBD - pierW / 2)],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "win-right",
      label: "Right Vellum Window Pane",
      role: "window",
      materialId: "mat-vellum-win",
      shape: "box",
      lengthMm: winH,
      widthMm: winW,
      thicknessMm: 0.5,
      position: [halfBW - T / 2, T + sillH + winH / 2, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Back Wall
    {
      id: "wall-back",
      label: "Rear Wall Panel",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: innerBW,
      widthMm: wallH,
      thicknessMm: T,
      position: [0, wallCenterY, -(halfBD - T / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Front Wall with Doorway
    {
      id: "wall-front-left",
      label: "Front Left Facade Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: frontPierW,
      widthMm: wallH,
      thicknessMm: T,
      position: [-(doorW / 2 + frontPierW / 2), wallCenterY, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-front-right",
      label: "Front Right Facade Pier",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: frontPierW,
      widthMm: wallH,
      thicknessMm: T,
      position: [doorW / 2 + frontPierW / 2, wallCenterY, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "wall-front-lintel",
      label: "Front Door Lintel Header",
      role: "wall",
      materialId: "mat-card-cream",
      shape: "box",
      lengthMm: doorW,
      widthMm: lintelH,
      thicknessMm: T,
      position: [0, T + doorH + lintelH / 2, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "front-door",
      label: "Terracotta Entry Door",
      role: "door",
      materialId: "mat-card-roof",
      shape: "box",
      lengthMm: Number((doorW - 1).toFixed(2)),
      widthMm: doorH,
      thicknessMm: T,
      position: [0, T + doorH / 2, halfBD - T * 1.6],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Gables
    {
      id: "gable-front",
      label: "Front Triangular Gable",
      role: "gable_wall",
      materialId: "mat-card-cream",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: gableH,
      thicknessMm: T,
      position: [0, T + wallH + gableH / 2, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "gable-rear",
      label: "Rear Triangular Gable",
      role: "gable_wall",
      materialId: "mat-card-cream",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: gableH,
      thicknessMm: T,
      position: [0, T + wallH + gableH / 2, -(halfBD - T / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    // Pitched Roof Slopes
    {
      id: "roof-left",
      label: "Left Pitched Roof Slope",
      role: "roof",
      materialId: "mat-card-roof",
      shape: "box",
      lengthMm: roofLen,
      widthMm: roofD,
      thicknessMm: T,
      position: [roofCenterX, roofCenterY, 0],
      rotation: [0, 0, alpha],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    },
    {
      id: "roof-right",
      label: "Right Pitched Roof Slope",
      role: "roof",
      materialId: "mat-card-roof",
      shape: "box",
      lengthMm: roofLen,
      widthMm: roofD,
      thicknessMm: T,
      position: [-roofCenterX, roofCenterY, 0],
      rotation: [0, 0, -alpha],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    },
  ];

  const connections: Connection[] = [
    {
      id: "conn-walls-base",
      partAId: "wall-left-sill",
      partBId: "base-pad",
      jointType: "glue_tab",
      fastenerSpec: "6mm Scored Cardstock Glue Tabs + PVA",
      quantity: 12,
      anchorPoints: [
        [-halfBW, T, 0],
        [halfBW, T, 0],
        [0, T, halfBD],
        [0, T, -halfBD],
      ],
      notes: "Fold bottom glue tabs inward and bond walls flush onto the base mat.",
    },
    {
      id: "conn-gable-crease",
      partAId: "gable-front",
      partBId: "wall-front-lintel",
      jointType: "fold_crease",
      fastenerSpec: "Scored Ridge & Eave Fold Creases",
      quantity: 4,
      anchorPoints: [
        [0, T + wallH, halfBD],
        [0, T + wallH, -halfBD],
      ],
      notes: "Score fold creases cleanly with a bone folder before folding gables upright.",
    },
    {
      id: "conn-roof-ridge",
      partAId: "roof-left",
      partBId: "roof-right",
      jointType: "glue_tab",
      fastenerSpec: "8mm Under-Ridge Craft Tab + PVA",
      quantity: 6,
      anchorPoints: [
        [0, apexY, -halfBD * 0.6],
        [0, apexY, 0],
        [0, apexY, halfBD * 0.6],
      ],
      notes: "Join both pitched roof slopes along the gable peaks with overhanging eaves.",
    },
  ];

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: "Cut & Score Base Mat",
      instruction: `Cut the ${W}×${D}mm base mat from ${T}mm cream cardstock and mark the inner cottage footprint.`,
      partIds: ["base-pad"],
    },
    {
      stepNumber: 2,
      title: "Assemble Walls, Vellum Windows & Entry Door",
      instruction:
        "Cut window apertures, bond translucent vellum panes behind the side piers, and glue the perimeter walls upright onto the base mat.",
      partIds: [
        "wall-left-sill",
        "wall-left-header",
        "wall-left-pier-f",
        "wall-left-pier-r",
        "win-left",
        "wall-right-sill",
        "wall-right-header",
        "wall-right-pier-f",
        "wall-right-pier-r",
        "win-right",
        "wall-back",
        "wall-front-left",
        "wall-front-right",
        "wall-front-lintel",
        "front-door",
      ],
    },
    {
      stepNumber: 3,
      title: "Attach Front & Rear Gables",
      instruction: "Align and glue the triangular front and rear gable walls atop the wall plates.",
      partIds: ["gable-front", "gable-rear"],
    },
    {
      stepNumber: 4,
      title: "Fold & Bond Pitched Roof Overhang",
      instruction:
        "Seat the two terracotta roof slopes flush along the gable rafters and bond at the ridge.",
      partIds: ["roof-left", "roof-right"],
    },
  ];

  return {
    metadata: {
      name: opts.title ?? "A4 Cardstock Miniature Gable Cottage",
      description:
        opts.description ??
        `Printable ${W}×${D}×${peakY}mm papercraft cottage in ${T}mm cardstock with recessed vellum windows, front doorway, triangular gables, and overhanging terracotta roof.`,
      category: "paper_craft",
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: peakY,
      units: opts.units ?? "mm",
      difficulty: "beginner",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}

export function buildPaperLanternBlueprint(
  opts: DomainBuildOptions = {}
): FurnitureBlueprint {
  const W = Math.max(80, Math.min(500, Math.round(opts.widthMm ?? 160)));
  const D = Math.max(80, Math.min(500, Math.round(opts.depthMm ?? 160)));
  const H = Math.max(120, Math.min(600, Math.round(opts.heightMm ?? 240)));
  const T = Math.max(0.4, Math.min(3, Number((opts.thicknessMm ?? 1).toFixed(1))));

  const bodyW = Math.max(60, Math.round(W * 0.875));
  const bodyD = Math.max(60, Math.round(D * 0.875));
  const postW = Math.max(8, Math.round(bodyW * 0.1));
  const railH = postW;

  const roofH = Math.max(30, Math.round((H - 2 * T) * 0.25));
  const bodyH = Math.max(60, Math.round(H - 2 * T - roofH - T));

  const halfBW = bodyW / 2;
  const halfBD = bodyD / 2;
  const innerSpanX = bodyW - 2 * postW;
  const innerSpanZ = bodyD - 2 * postW;
  const panelH = bodyH - 2 * railH;

  const alpha = Math.atan2(roofH, halfBW);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const eaveX = Math.max(8, Math.round((W - bodyW) * 0.65));
  const xEave = -(halfBW + eaveX);
  const apexY = T + bodyH + T + roofH;
  const yEave = apexY - (roofH / halfBW) * (halfBW + eaveX);
  const roofLen = Number(Math.hypot(Math.abs(xEave), apexY - yEave).toFixed(2));
  const roofD = Math.round(bodyD + 2 * eaveX);
  const roofCenterX = Number((xEave / 2 - (T / 2) * sinA).toFixed(2));
  const roofCenterY = Number(((apexY + yEave) / 2 + (T / 2) * cosA).toFixed(2));
  const peakY = Math.round(apexY + T * cosA);

  const stock = choosePaperStock(Math.max(W, bodyH, roofD), Math.max(D, bodyW, roofLen));

  const frameHex = opts.primaryColorHex ?? "#3F3A36";
  const vellumHex = opts.secondaryColorHex ?? "#FEF3C7";

  const materials: Material[] = [
    {
      id: "mat-kraft-frame",
      name: `${T}mm Charcoal Kraft Cardstock (${stock.label})`,
      type: "paper_sheet",
      thicknessMm: T,
      stockWidthMm: stock.stockWidthMm,
      stockLengthMm: stock.stockLengthMm,
      colorHex: frameHex,
      woodGrain: false,
      pricePerStockUnit: 1.9,
    },
    {
      id: "mat-vellum-shade",
      name: "0.5mm Translucent Ivory Vellum Diffuser",
      type: "glass",
      thicknessMm: 0.5,
      stockWidthMm: stock.stockWidthMm,
      stockLengthMm: stock.stockLengthMm,
      colorHex: vellumHex,
      woodGrain: false,
      pricePerStockUnit: 1.6,
    },
  ];

  const postCenterY = T + bodyH / 2;
  const lowerRailY = T + railH / 2;
  const upperRailY = T + bodyH - railH / 2;
  const roofCollarY = T + bodyH + T / 2;

  const parts: Part[] = [
    {
      id: "base-pad",
      label: "Lantern Base Plinth",
      role: "base_pad",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: W,
      widthMm: D,
      thicknessMm: T,
      position: [0, T / 2, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
    // 4 Front/Back Corner Face Strips
    ...(
      [
        ["post-fl-z", "Front-Left Corner Post Face", -(halfBW - postW / 2), halfBD - T / 2],
        ["post-fr-z", "Front-Right Corner Post Face", halfBW - postW / 2, halfBD - T / 2],
        ["post-rl-z", "Rear-Left Corner Post Face", -(halfBW - postW / 2), -(halfBD - T / 2)],
        ["post-rr-z", "Rear-Right Corner Post Face", halfBW - postW / 2, -(halfBD - T / 2)],
      ] as const
    ).map(([id, label, px, pz]) => ({
      id,
      label,
      role: "post",
      materialId: "mat-kraft-frame",
      shape: "box" as const,
      lengthMm: postW,
      widthMm: bodyH,
      thicknessMm: T,
      position: [px, postCenterY, pz] as [number, number, number],
      rotation: [Math.PI / 2, 0, 0] as [number, number, number],
      grainDirection: "none" as const,
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    })),
    // 4 Left/Right Corner Side Strips (trimmed by T so zero corner overlap)
    ...(
      [
        ["post-fl-x", "Front-Left Corner Post Return", -(halfBW - T / 2), halfBD - T - (postW - T) / 2],
        ["post-fr-x", "Front-Right Corner Post Return", halfBW - T / 2, halfBD - T - (postW - T) / 2],
        ["post-rl-x", "Rear-Left Corner Post Return", -(halfBW - T / 2), -(halfBD - T - (postW - T) / 2)],
        ["post-rr-x", "Rear-Right Corner Post Return", halfBW - T / 2, -(halfBD - T - (postW - T) / 2)],
      ] as const
    ).map(([id, label, px, pz]) => ({
      id,
      label,
      role: "post",
      materialId: "mat-kraft-frame",
      shape: "box" as const,
      lengthMm: bodyH,
      widthMm: postW - T,
      thicknessMm: T,
      position: [px, postCenterY, pz] as [number, number, number],
      rotation: [0, 0, Math.PI / 2] as [number, number, number],
      grainDirection: "none" as const,
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    })),
    // Lower & Upper Perimeter Rails
    ...(
      [
        ["rail-front-low", "Front Lower Rail", [0, lowerRailY, halfBD - T / 2], [Math.PI / 2, 0, 0], innerSpanX],
        ["rail-front-top", "Front Upper Rail", [0, upperRailY, halfBD - T / 2], [Math.PI / 2, 0, 0], innerSpanX],
        ["rail-rear-low", "Rear Lower Rail", [0, lowerRailY, -(halfBD - T / 2)], [Math.PI / 2, 0, 0], innerSpanX],
        ["rail-rear-top", "Rear Upper Rail", [0, upperRailY, -(halfBD - T / 2)], [Math.PI / 2, 0, 0], innerSpanX],
      ] as const
    ).map(([id, label, position, rotation, len]) => ({
      id,
      label,
      role: "rail",
      materialId: "mat-kraft-frame",
      shape: "box" as const,
      lengthMm: len,
      widthMm: railH,
      thicknessMm: T,
      position: [...position] as [number, number, number],
      rotation: [...rotation] as [number, number, number],
      grainDirection: "none" as const,
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    })),
    ...(
      [
        ["rail-left-low", "Left Lower Rail", [-(halfBW - T / 2), lowerRailY, 0]],
        ["rail-left-top", "Left Upper Rail", [-(halfBW - T / 2), upperRailY, 0]],
        ["rail-right-low", "Right Lower Rail", [halfBW - T / 2, lowerRailY, 0]],
        ["rail-right-top", "Right Upper Rail", [halfBW - T / 2, upperRailY, 0]],
      ] as const
    ).map(([id, label, position]) => ({
      id,
      label,
      role: "rail",
      materialId: "mat-kraft-frame",
      shape: "box" as const,
      lengthMm: railH,
      widthMm: innerSpanZ,
      thicknessMm: T,
      position: [...position] as [number, number, number],
      rotation: [0, 0, Math.PI / 2] as [number, number, number],
      grainDirection: "none" as const,
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    })),
    // 4 Translucent Vellum Diffuser Panels
    {
      id: "vellum-front",
      label: "Front Vellum Diffuser",
      role: "diffuser",
      materialId: "mat-vellum-shade",
      shape: "box",
      lengthMm: innerSpanX,
      widthMm: panelH,
      thicknessMm: 0.5,
      position: [0, postCenterY, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "vellum-rear",
      label: "Rear Vellum Diffuser",
      role: "diffuser",
      materialId: "mat-vellum-shade",
      shape: "box",
      lengthMm: innerSpanX,
      widthMm: panelH,
      thicknessMm: 0.5,
      position: [0, postCenterY, -(halfBD - T / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "vellum-left",
      label: "Left Vellum Diffuser",
      role: "diffuser",
      materialId: "mat-vellum-shade",
      shape: "box",
      lengthMm: panelH,
      widthMm: innerSpanZ,
      thicknessMm: 0.5,
      position: [-(halfBW - T / 2), postCenterY, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "vellum-right",
      label: "Right Vellum Diffuser",
      role: "diffuser",
      materialId: "mat-vellum-shade",
      shape: "box",
      lengthMm: panelH,
      widthMm: innerSpanZ,
      thicknessMm: 0.5,
      position: [halfBW - T / 2, postCenterY, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Outer Horizontal Shoji Lattice Bars (flush outside vellum)
    {
      id: "lattice-front",
      label: "Front Shoji Mid Bar",
      role: "lattice",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: innerSpanX,
      widthMm: 5,
      thicknessMm: T,
      position: [0, postCenterY, halfBD + T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "lattice-rear",
      label: "Rear Shoji Mid Bar",
      role: "lattice",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: innerSpanX,
      widthMm: 5,
      thicknessMm: T,
      position: [0, postCenterY, -(halfBD + T / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "lattice-left",
      label: "Left Shoji Mid Bar",
      role: "lattice",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: 5,
      widthMm: innerSpanZ,
      thicknessMm: T,
      position: [-(halfBW + T / 2), postCenterY, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    {
      id: "lattice-right",
      label: "Right Shoji Mid Bar",
      role: "lattice",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: 5,
      widthMm: innerSpanZ,
      thicknessMm: T,
      position: [halfBW + T / 2, postCenterY, 0],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    },
    // Top Eave Collar + Gable Crown Roof
    {
      id: "top-collar",
      label: "Lantern Top Collar Deck",
      role: "top_panel",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: bodyW,
      widthMm: bodyD,
      thicknessMm: T,
      position: [0, roofCollarY, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "gable-front",
      label: "Front Crown Gable",
      role: "gable_wall",
      materialId: "mat-kraft-frame",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: roofH,
      thicknessMm: T,
      position: [0, T + bodyH + T + roofH / 2, halfBD - T / 2],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "gable-rear",
      label: "Rear Crown Gable",
      role: "gable_wall",
      materialId: "mat-kraft-frame",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: roofH,
      thicknessMm: T,
      position: [0, T + bodyH + T + roofH / 2, -(halfBD - T / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "roof-left",
      label: "Left Pagoda Roof Canopy",
      role: "roof",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: roofLen,
      widthMm: roofD,
      thicknessMm: T,
      position: [roofCenterX, roofCenterY, 0],
      rotation: [0, 0, alpha],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "roof-right",
      label: "Right Pagoda Roof Canopy",
      role: "roof",
      materialId: "mat-kraft-frame",
      shape: "box",
      lengthMm: roofLen,
      widthMm: roofD,
      thicknessMm: T,
      position: [-roofCenterX, roofCenterY, 0],
      rotation: [0, 0, -alpha],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
  ];

  const connections: Connection[] = [
    {
      id: "conn-frame-folds",
      partAId: "post-fl-z",
      partBId: "post-fl-x",
      jointType: "fold_crease",
      fastenerSpec: "90° Scored Corner Fold Crease",
      quantity: 4,
      anchorPoints: [
        [-halfBW, postCenterY, halfBD],
        [halfBW, postCenterY, halfBD],
        [-halfBW, postCenterY, -halfBD],
        [halfBW, postCenterY, -halfBD],
      ],
      notes: "Score and fold corner frame tabs cleanly at 90 degrees.",
    },
    {
      id: "conn-vellum-bond",
      partAId: "vellum-front",
      partBId: "rail-front-low",
      jointType: "glue_tab",
      fastenerSpec: "Double-Sided Craft Tape / PVA Glue",
      quantity: 16,
      anchorPoints: [
        [0, lowerRailY, halfBD],
        [0, lowerRailY, -halfBD],
        [-halfBW, lowerRailY, 0],
        [halfBW, lowerRailY, 0],
      ],
      notes: "Adhere translucent ivory vellum diffuser sheets behind the lattice frames.",
    },
    {
      id: "conn-crown-cap",
      partAId: "top-collar",
      partBId: "roof-left",
      jointType: "slot_tab",
      fastenerSpec: "4mm Interlocking Crown Tab + PVA",
      quantity: 8,
      anchorPoints: [
        [0, apexY, halfBD],
        [0, apexY, -halfBD],
      ],
      notes: "Slot and bond the pitched lantern canopy over the top collar.",
    },
  ];

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: "Fold Base & Four-Sided Lantern Frame",
      instruction:
        "Bond the corner posts and horizontal perimeter rails onto the base plinth to form a rigid shoji tower frame.",
      partIds: parts.filter((p) => p.assemblyStep === 1).map((p) => p.id),
    },
    {
      stepNumber: 2,
      title: "Mount Vellum Diffusers & Lattice Bars",
      instruction:
        "Attach the four translucent vellum panels inside the bays and center the shoji crossbars externally.",
      partIds: parts.filter((p) => p.assemblyStep === 2).map((p) => p.id),
    },
    {
      stepNumber: 3,
      title: "Cap with Gable Canopy Roof",
      instruction:
        "Seat the top collar deck, attach front/rear gables, and glue the overhanging roof slopes.",
      partIds: parts.filter((p) => p.assemblyStep === 3).map((p) => p.id),
    },
  ];

  return {
    metadata: {
      name: opts.title ?? "Origami Shoji Paper Desk Lantern",
      description:
        opts.description ??
        `Printable ${W}×${D}×${peakY}mm architectural paper desk lantern with charcoal kraft frame, translucent vellum light diffusers, and pagoda gable canopy.`,
      category: "paper_craft",
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: peakY,
      units: opts.units ?? "mm",
      difficulty: "beginner",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}

export function buildSteelPortalFrameBlueprint(
  opts: DomainBuildOptions & {
    bays?: number;
    fastenerStyle?: "hybrid" | "bolted" | "riveted";
  } = {}
): FurnitureBlueprint {
  const W = Math.max(3000, Math.min(20000, Math.round(opts.widthMm ?? 6000)));
  const D = Math.max(3000, Math.min(28000, Math.round(opts.depthMm ?? 8000)));
  const H = Math.max(2800, Math.min(9000, Math.round(opts.heightMm ?? 4500)));
  const fastenerStyle = opts.fastenerStyle ?? "hybrid";

  const footingSize = 600;
  const footingH = 300;
  const sec = 150;
  const purlinSec = 80;
  const plateT = 16;
  const basePlateSize = 340;

  const colX = W / 2 - footingSize / 2;
  const colSpanZ = D - footingSize;
  const requestedBays = opts.bays ?? Math.max(2, Math.round(colSpanZ / 3500));
  const minSafeBays = Math.max(1, Math.ceil(colSpanZ / 5600));
  const bays = Math.max(requestedBays, minSafeBays);
  const bayPitch = colSpanZ / bays;
  const purlinLen = Number((bayPitch - sec).toFixed(2));
  const platedStrutLen = Number((bayPitch - sec - 2 * plateT).toFixed(2));

  const colBaseY = footingH + plateT;
  const colH = Math.max(2000, Math.round((H - colBaseY) * 0.76));
  const eaveTopY = colBaseY + colH;
  const ridgeBottomY = Math.max(eaveTopY + 350, H - sec);

  const halfSpanX = colX + sec / 2;
  const ridgeRise = ridgeBottomY - eaveTopY;
  const alpha = Math.atan2(ridgeRise, halfSpanX);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const rafterLen = Number(Math.hypot(halfSpanX, ridgeRise).toFixed(2));
  const rafterCenterX = Number((-(halfSpanX / 2) - (sec / 2) * sinA).toFixed(2));
  const rafterCenterY = Number(((eaveTopY + ridgeBottomY) / 2 + (sec / 2) * cosA).toFixed(2));
  const peakY = Math.round(ridgeBottomY + sec * cosA);

  const steelStockLen = rafterLen > 5800 ? 12000 : 6000;
  const steelHex = opts.primaryColorHex ?? "#334155";
  const purlinHex = opts.secondaryColorHex ?? "#64748B";

  const materials: Material[] = [
    {
      id: "mat-concrete-pad",
      name: "C30 Reinforced Concrete Pad Footing",
      type: "concrete",
      thicknessMm: footingH,
      stockWidthMm: 1000,
      stockLengthMm: 1000,
      colorHex: "#9CA3AF",
      woodGrain: false,
      pricePerStockUnit: 155,
    },
    {
      id: "mat-steel-ibeam",
      name: `HEA ${sec} Structural Steel I-Beam`,
      type: "steel_section",
      thicknessMm: sec,
      stockWidthMm: sec,
      stockLengthMm: steelStockLen,
      colorHex: steelHex,
      woodGrain: false,
      pricePerStockUnit: steelStockLen > 6000 ? 440 : 240,
    },
    {
      id: "mat-steel-purlin",
      name: `${purlinSec}×${purlinSec}mm Galvanized Steel SHS Purlin`,
      type: "metal_tube",
      thicknessMm: purlinSec,
      stockWidthMm: purlinSec,
      stockLengthMm: 6000,
      colorHex: purlinHex,
      woodGrain: false,
      pricePerStockUnit: 96,
    },
    {
      id: "mat-steel-plate",
      name: `${plateT}mm S355 Structural Steel Connection Plate`,
      type: "sheet",
      thicknessMm: plateT,
      stockWidthMm: 1200,
      stockLengthMm: 2400,
      colorHex: "#475569",
      woodGrain: false,
      pricePerStockUnit: 195,
    },
  ];

  const parts: Part[] = [];
  const connections: Connection[] = [];
  const step1Ids: string[] = [];
  const step2Ids: string[] = [];
  const step3Ids: string[] = [];

  const frameZs: number[] = [];
  for (let i = 0; i <= bays; i++) {
    frameZs.push(Number((-colSpanZ / 2 + i * bayPitch).toFixed(2)));
  }

  const eaveStrutY = eaveTopY - purlinSec / 2;
  const kneeGussetY = eaveTopY - 20;
  const kneeGussetBottomY = kneeGussetY - 120;
  const ridgeSpliceY = ridgeBottomY + sec / 2;
  const braceLowGussetY = colBaseY + 140;
  const braceHighGussetY = kneeGussetBottomY - 120;

  const baseAnchorPts: Array<[number, number, number]> = [];
  const eaveBoltPts: Array<[number, number, number]> = [];
  const ridgeBoltPts: Array<[number, number, number]> = [];
  const braceRivetPts: Array<[number, number, number]> = [];

  frameZs.forEach((fz, idx) => {
    const num = idx + 1;
    const fL = `footing-l-${num}`;
    const fR = `footing-r-${num}`;
    const bpL = `base-plate-l-${num}`;
    const bpR = `base-plate-r-${num}`;
    const cL = `col-l-${num}`;
    const cR = `col-r-${num}`;
    const rL = `rafter-l-${num}`;
    const rR = `rafter-r-${num}`;

    parts.push(
      {
        id: fL,
        label: `Frame ${num} Left Pad Footing`,
        role: "footing",
        materialId: "mat-concrete-pad",
        shape: "box",
        lengthMm: footingSize,
        widthMm: footingSize,
        thicknessMm: footingH,
        position: [-colX, footingH / 2, fz],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: fR,
        label: `Frame ${num} Right Pad Footing`,
        role: "footing",
        materialId: "mat-concrete-pad",
        shape: "box",
        lengthMm: footingSize,
        widthMm: footingSize,
        thicknessMm: footingH,
        position: [colX, footingH / 2, fz],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: bpL,
        label: `Frame ${num} Left Steel Base Plate`,
        role: "base_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: basePlateSize,
        widthMm: basePlateSize,
        thicknessMm: plateT,
        position: [-colX, footingH + plateT / 2, fz],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: bpR,
        label: `Frame ${num} Right Steel Base Plate`,
        role: "base_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: basePlateSize,
        widthMm: basePlateSize,
        thicknessMm: plateT,
        position: [colX, footingH + plateT / 2, fz],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: cL,
        label: `Frame ${num} Left Steel H-Column`,
        role: "column",
        materialId: "mat-steel-ibeam",
        shape: "i_beam",
        lengthMm: colH,
        widthMm: sec,
        thicknessMm: sec,
        position: [-colX, colBaseY + colH / 2, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: cR,
        label: `Frame ${num} Right Steel H-Column`,
        role: "column",
        materialId: "mat-steel-ibeam",
        shape: "i_beam",
        lengthMm: colH,
        widthMm: sec,
        thicknessMm: sec,
        position: [colX, colBaseY + colH / 2, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: rL,
        label: `Frame ${num} Left Portal Rafter`,
        role: "rafter",
        materialId: "mat-steel-ibeam",
        shape: "i_beam",
        lengthMm: rafterLen,
        widthMm: sec,
        thicknessMm: sec,
        position: [rafterCenterX, rafterCenterY, fz],
        rotation: [0, 0, alpha],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: rR,
        label: `Frame ${num} Right Portal Rafter`,
        role: "rafter",
        materialId: "mat-steel-ibeam",
        shape: "i_beam",
        lengthMm: rafterLen,
        widthMm: sec,
        thicknessMm: sec,
        position: [-rafterCenterX, rafterCenterY, fz],
        rotation: [0, 0, -alpha],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      // Eave Knee Moment Gusset Plates (front & rear Z faces)
      {
        id: `knee-plate-lf-${num}`,
        label: `Frame ${num} Left Knee Gusset (Front)`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 240,
        widthMm: 240,
        thicknessMm: plateT,
        position: [-colX, kneeGussetY, fz + sec / 2 + plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: `knee-plate-lb-${num}`,
        label: `Frame ${num} Left Knee Gusset (Rear)`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 240,
        widthMm: 240,
        thicknessMm: plateT,
        position: [-colX, kneeGussetY, fz - sec / 2 - plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: `knee-plate-rf-${num}`,
        label: `Frame ${num} Right Knee Gusset (Front)`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 240,
        widthMm: 240,
        thicknessMm: plateT,
        position: [colX, kneeGussetY, fz + sec / 2 + plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: `knee-plate-rb-${num}`,
        label: `Frame ${num} Right Knee Gusset (Rear)`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 240,
        widthMm: 240,
        thicknessMm: plateT,
        position: [colX, kneeGussetY, fz - sec / 2 - plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      // Apex Ridge Splice Plates (front & rear Z faces)
      {
        id: `ridge-splice-f-${num}`,
        label: `Frame ${num} Apex Splice Plate (Front)`,
        role: "splice_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 420,
        widthMm: 160,
        thicknessMm: plateT,
        position: [0, ridgeSpliceY, fz + sec / 2 + plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: `ridge-splice-b-${num}`,
        label: `Frame ${num} Apex Splice Plate (Rear)`,
        role: "splice_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 420,
        widthMm: 160,
        thicknessMm: plateT,
        position: [0, ridgeSpliceY, fz - sec / 2 - plateT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      // Outer Column Wind-Brace Gusset Plates (for rivets / bolts)
      {
        id: `brace-gusset-ll-${num}`,
        label: `Frame ${num} Left Lower Brace Gusset`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 200,
        widthMm: 200,
        thicknessMm: plateT,
        position: [-(colX + sec / 2 + plateT / 2), braceLowGussetY, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: `brace-gusset-lh-${num}`,
        label: `Frame ${num} Left Upper Brace Gusset`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 200,
        widthMm: 200,
        thicknessMm: plateT,
        position: [-(colX + sec / 2 + plateT / 2), braceHighGussetY, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: `brace-gusset-rl-${num}`,
        label: `Frame ${num} Right Lower Brace Gusset`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 200,
        widthMm: 200,
        thicknessMm: plateT,
        position: [colX + sec / 2 + plateT / 2, braceLowGussetY, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: `brace-gusset-rh-${num}`,
        label: `Frame ${num} Right Upper Brace Gusset`,
        role: "gusset_plate",
        materialId: "mat-steel-plate",
        shape: "box",
        lengthMm: 200,
        widthMm: 200,
        thicknessMm: plateT,
        position: [colX + sec / 2 + plateT / 2, braceHighGussetY, fz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      }
    );

    // 4-corner anchor bolt coordinates per base plate
    for (const sx of [-1, 1]) {
      for (const dx of [-115, 115]) {
        for (const dz of [-115, 115]) {
          baseAnchorPts.push([sx * colX + dx, colBaseY, fz + dz]);
        }
      }
    }

    // 4-bolt array per eave knee gusset
    for (const sx of [-1, 1]) {
      for (const dx of [-55, 55]) {
        for (const dy of [-55, 55]) {
          eaveBoltPts.push([sx * colX + dx, kneeGussetY + dy, fz]);
        }
      }
    }

    // 8-bolt array per apex ridge splice plate
    for (const dx of [-145, -75, 75, 145]) {
      for (const dy of [-32, 32]) {
        ridgeBoltPts.push([dx, ridgeSpliceY + dy, fz]);
      }
    }

    // 4-rivet grid per outer wind-brace gusset plate
    for (const sx of [-1, 1]) {
      const gx = sx * (colX + sec / 2 + plateT / 2);
      for (const gy of [braceLowGussetY, braceHighGussetY]) {
        for (const dz of [-50, 50]) {
          for (const dy of [-50, 50]) {
            braceRivetPts.push([gx, gy + dy, fz + dz]);
          }
        }
      }
    }

    step1Ids.push(fL, fR);
    step2Ids.push(
      bpL,
      bpR,
      cL,
      cR,
      rL,
      rR,
      `knee-plate-lf-${num}`,
      `knee-plate-lb-${num}`,
      `knee-plate-rf-${num}`,
      `knee-plate-rb-${num}`,
      `ridge-splice-f-${num}`,
      `ridge-splice-b-${num}`
    );
    step3Ids.push(
      `brace-gusset-ll-${num}`,
      `brace-gusset-lh-${num}`,
      `brace-gusset-rl-${num}`,
      `brace-gusset-rh-${num}`
    );
  });

  // Longitudinal eave struts, mid-slope purlins, ridge struts & side-bay wind braces
  const midPurlinX = halfSpanX / 2;
  const midPurlinY = Number(((eaveTopY + ridgeBottomY) / 2 + sec / (2 * cosA)).toFixed(2));
  const ridgeStrutY = Number((ridgeBottomY + sec / (2 * cosA)).toFixed(2));

  const braceBoxH = kneeGussetBottomY - colBaseY;
  const braceBoxW = platedStrutLen;
  const theta = Math.atan2(braceBoxH, braceBoxW);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const maxHalfByY = (braceBoxH / 2 - (purlinSec / 2) * cosT) / sinT;
  const maxHalfByZ = (braceBoxW / 2 - (purlinSec / 2) * sinT) / cosT;
  const diagLen = Number((2 * Math.max(200, Math.min(maxHalfByY, maxHalfByZ))).toFixed(2));
  const braceCenterY = Number((colBaseY + braceBoxH / 2).toFixed(2));

  const purlinScrewPts: Array<[number, number, number]> = [];

  for (let b = 0; b < bays; b++) {
    const bayMidZ = Number(((frameZs[b] + frameZs[b + 1]) / 2).toFixed(2));
    const zNearStart = frameZs[b] + sec / 2 + plateT + 45;
    const zNearEnd = frameZs[b + 1] - sec / 2 - plateT - 45;
    const bn = b + 1;

    const eL = `eave-strut-l-${bn}`;
    const eR = `eave-strut-r-${bn}`;
    const pL = `purlin-l-${bn}`;
    const pR = `purlin-r-${bn}`;
    const rS = `ridge-strut-${bn}`;
    const brL = `brace-l-${bn}`;
    const brR = `brace-r-${bn}`;

    parts.push(
      {
        id: eL,
        label: `Bay ${bn} Left Eave Strut`,
        role: "eave_strut",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: platedStrutLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [-colX, eaveStrutY, bayMidZ],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: eR,
        label: `Bay ${bn} Right Eave Strut`,
        role: "eave_strut",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: platedStrutLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [colX, eaveStrutY, bayMidZ],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: pL,
        label: `Bay ${bn} Left Mid Roof Purlin`,
        role: "purlin",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: purlinLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [-midPurlinX, midPurlinY, bayMidZ],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: pR,
        label: `Bay ${bn} Right Mid Roof Purlin`,
        role: "purlin",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: purlinLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [midPurlinX, midPurlinY, bayMidZ],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: rS,
        label: `Bay ${bn} Ridge Beam Strut`,
        role: "ridge_beam",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: platedStrutLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [0, ridgeStrutY, bayMidZ],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: brL,
        label: `Bay ${bn} Left Diagonal Wind Brace`,
        role: "brace",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: diagLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [-colX, braceCenterY, bayMidZ],
        rotation: [b % 2 === 0 ? theta : -theta, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: brR,
        label: `Bay ${bn} Right Diagonal Wind Brace`,
        role: "brace",
        materialId: "mat-steel-purlin",
        shape: "box",
        lengthMm: diagLen,
        widthMm: purlinSec,
        thicknessMm: purlinSec,
        position: [colX, braceCenterY, bayMidZ],
        rotation: [b % 2 === 0 ? theta : -theta, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      }
    );

    for (const zEnd of [zNearStart, zNearEnd]) {
      purlinScrewPts.push(
        [-colX - 20, eaveStrutY + purlinSec / 2, zEnd],
        [-colX + 20, eaveStrutY + purlinSec / 2, zEnd],
        [colX - 20, eaveStrutY + purlinSec / 2, zEnd],
        [colX + 20, eaveStrutY + purlinSec / 2, zEnd],
        [-midPurlinX, midPurlinY + purlinSec / 2, zEnd],
        [midPurlinX, midPurlinY + purlinSec / 2, zEnd],
        [0, ridgeStrutY + purlinSec / 2, zEnd]
      );
    }

    step3Ids.push(eL, eR, pL, pR, rS, brL, brR);
  }

  const useRivetsForKnee = fastenerStyle === "riveted";
  const useBoltsForBrace = fastenerStyle === "bolted";

  connections.push(
    {
      id: "conn-base-anchor-bolts",
      partAId: "base-plate-l-1",
      partBId: "footing-l-1",
      jointType: "base_plate",
      fastenerSpec: "M20 × 280mm Anchor Bolt + Heavy Washer + Double Hex Nut (ASTM F1554)",
      quantity: baseAnchorPts.length,
      anchorPoints: baseAnchorPts,
      notes: "Anchor column base plates onto concrete pad footings with leveled double hex nuts.",
      fastenerDetail: {
        kind: "anchor_bolt_nut",
        diameterMm: 20,
        lengthMm: 75,
        grade: "ASTM F1554 Gr.55",
        includeNut: true,
        includeWasher: true,
        axis: [0, 1, 0],
        plateSizeMm: [basePlateSize, basePlateSize, plateT],
      },
    },
    {
      id: "conn-eave-fasteners",
      partAId: "rafter-l-1",
      partBId: "col-l-1",
      jointType: useRivetsForKnee ? "rivet" : "hex_bolt",
      fastenerSpec: useRivetsForKnee
        ? `Ø20 × ${sec + plateT * 2}mm Hot-Driven Dome-Head Rivet (ASTM A502)`
        : `M20 × ${sec + plateT * 2 + 18}mm ISO 8.8 Structural Hex Bolt + 2× Washer + Hex Nut`,
      quantity: eaveBoltPts.length,
      anchorPoints: eaveBoltPts,
      notes:
        "Clamp column and portal rafter flanges between front and rear 16mm eave knee gusset plates.",
      fastenerDetail: {
        kind: useRivetsForKnee ? "rivet" : "hex_bolt_nut",
        diameterMm: 20,
        lengthMm: sec + plateT * 2 + (useRivetsForKnee ? 0 : 18),
        grade: useRivetsForKnee ? "ASTM A502 Gr.1" : "ISO 8.8",
        includeNut: !useRivetsForKnee,
        includeWasher: !useRivetsForKnee,
        axis: [0, 0, 1],
        plateSizeMm: [240, 240, plateT],
      },
    },
    {
      id: "conn-ridge-splice-bolts",
      partAId: "rafter-l-1",
      partBId: "rafter-r-1",
      jointType: useRivetsForKnee ? "rivet" : "splice_plate",
      fastenerSpec: useRivetsForKnee
        ? `Ø20 × ${sec + plateT * 2}mm Hot-Driven Dome-Head Rivet (ASTM A502)`
        : `M20 × ${sec + plateT * 2 + 18}mm ISO 8.8 Apex Splice Hex Bolt + 2× Washer + Hex Nut`,
      quantity: ridgeBoltPts.length,
      anchorPoints: ridgeBoltPts,
      notes: "Join opposing rafters at the ridge apex with paired 420×160mm steel splice plates.",
      fastenerDetail: {
        kind: useRivetsForKnee ? "rivet" : "hex_bolt_nut",
        diameterMm: 20,
        lengthMm: sec + plateT * 2 + (useRivetsForKnee ? 0 : 18),
        grade: useRivetsForKnee ? "ASTM A502 Gr.1" : "ISO 8.8",
        includeNut: !useRivetsForKnee,
        includeWasher: !useRivetsForKnee,
        axis: [0, 0, 1],
        plateSizeMm: [420, 160, plateT],
      },
    },
    {
      id: "conn-brace-rivets",
      partAId: "brace-l-1",
      partBId: "col-l-1",
      jointType: useBoltsForBrace ? "hex_bolt" : "rivet",
      fastenerSpec: useBoltsForBrace
        ? "M16 × 55mm ISO 8.8 Hex Bolt + 2× Washer + Hex Nut"
        : "Ø16 × 45mm Hot-Driven Dome-Head Steel Rivet (ASTM A502)",
      quantity: braceRivetPts.length,
      anchorPoints: braceRivetPts,
      notes: "Fasten side-bay wind brace gusset plates onto outer column flanges.",
      fastenerDetail: {
        kind: useBoltsForBrace ? "hex_bolt_nut" : "rivet",
        diameterMm: 16,
        lengthMm: 46,
        grade: useBoltsForBrace ? "ISO 8.8" : "ASTM A502 Gr.1",
        includeNut: useBoltsForBrace,
        includeWasher: useBoltsForBrace,
        axis: [1, 0, 0],
        plateSizeMm: [200, 200, plateT],
      },
    },
    {
      id: "conn-purlin-tek-screws",
      partAId: "purlin-l-1",
      partBId: "rafter-l-1",
      jointType: "self_drilling_screw",
      fastenerSpec: "#14 × 38mm Hex-Washer Self-Drilling Tek Screw (410 SS)",
      quantity: purlinScrewPts.length,
      anchorPoints: purlinScrewPts,
      notes: "Secure SHS roof purlins and eave struts to portal cleat angles with self-drilling hex screws.",
      fastenerDetail: {
        kind: "hex_screw",
        diameterMm: 8,
        lengthMm: 38,
        grade: "410 SS",
        includeNut: false,
        includeWasher: true,
        axis: [0, 1, 0],
      },
    }
  );

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: "Pour Reinforced Concrete Pad Footings",
      instruction: `Excavate and cast ${
        (bays + 1) * 2
      } concrete pad footings (${footingSize}×${footingSize}×${footingH}mm) with M20 anchor bolt templates.`,
      partIds: step1Ids,
    },
    {
      stepNumber: 2,
      title: `Set Base Plates & Bolt ${bays + 1} Steel Portal Bents`,
      instruction:
        "Level base plates on anchor bolts, crane-set wide-flange H-columns, and bolt eave knee gussets and apex ridge splice plates.",
      partIds: step2Ids,
    },
    {
      stepNumber: 3,
      title: "Fasten Purlins, Riveted Gussets & Wind Bracing",
      instruction:
        "Fasten eave struts and roof purlins with #14 self-drilling screws, rivet outer column wind-brace gussets, and install diagonal braces.",
      partIds: step3Ids,
    },
  ];

  return {
    metadata: {
      name: opts.title ?? `${bays}-Bay Steel Portal Frame Structure`,
      description:
        opts.description ??
        `Detailed ${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m × ${(peakY / 1000).toFixed(
          1
        )}m structural steel portal frame hall with ${
          bays + 1
        } HEA I-beam bents, S355 steel base/gusset/splice plates, M20 bolts & nuts, Ø16 dome rivets, and #14 Tek screws.`,
      category: "steel_structure",
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: peakY,
      units: opts.units ?? "m",
      difficulty: "intermediate",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}

export function buildGableHouseBlueprint(
  opts: DomainBuildOptions & { wallType?: "sheet" | "masonry" } = {}
): FurnitureBlueprint {
  const W = Math.max(2400, Math.min(10000, Math.round(opts.widthMm ?? 4800)));
  const D = Math.max(2400, Math.min(14000, Math.round(opts.depthMm ?? 6000)));
  const H = Math.max(2800, Math.min(6800, Math.round(opts.heightMm ?? 4100)));

  const eave = 300;
  const wallT = 100;
  const slabT = 200;
  const postSize = 140;
  const roofT = 100;

  const bodyW = W - 2 * eave;
  const bodyD = D - 2 * eave;
  const halfBW = bodyW / 2;
  const halfBD = bodyD / 2;

  const wallH = Math.max(2000, Math.round((H - slabT) * 0.615));
  const gableH = Math.max(600, Math.round(H - slabT - wallH - 90));

  const alpha = Math.atan2(gableH, halfBW);
  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);
  const apexY = slabT + wallH + gableH;
  const xEave = -(halfBW + eave);
  const yEave = apexY - (gableH / halfBW) * (halfBW + eave);
  const roofLen = Number(Math.hypot(Math.abs(xEave), apexY - yEave).toFixed(2));
  const roofCenterX = Number((xEave / 2 - (roofT / 2) * sinA).toFixed(2));
  const roofCenterY = Number(((apexY + yEave) / 2 + (roofT / 2) * cosA).toFixed(2));
  const peakY = Math.round(apexY + roofT * cosA);

  const wallMatType: MaterialType = opts.wallType === "masonry" ? "masonry" : "sheet";
  const wallHex =
    opts.primaryColorHex ?? (wallMatType === "masonry" ? "#9A5B47" : "#E8DFD1");
  const roofHex = opts.secondaryColorHex ?? "#475569";

  const nRoofSegs = Math.max(2, Math.ceil(D / 1200));
  const roofSegW = Number((D / nRoofSegs).toFixed(2));
  const roofStockL = Math.max(3600, Math.ceil((roofLen + 100) / 600) * 600);
  const gableStockL = Math.max(4600, Math.ceil((bodyW + 200) / 200) * 200);
  const gableStockW = Math.max(1500, Math.ceil((gableH + 100) / 100) * 100);
  const maxTimberLen = Math.max(3000, wallH + gableH, 4800);

  const materials: Material[] = [
    {
      id: "mat-concrete-slab",
      name: `${slabT}mm Reinforced Concrete Foundation Slab`,
      type: "concrete",
      thicknessMm: slabT,
      stockWidthMm: 1000,
      stockLengthMm: 1000,
      colorHex: "#9CA3AF",
      woodGrain: false,
      pricePerStockUnit: 155,
    },
    {
      id: "mat-timber-post",
      name: `${postSize}×${postSize}mm Glulam Structural Timber`,
      type: "lumber",
      thicknessMm: postSize,
      stockWidthMm: postSize,
      stockLengthMm: Math.ceil((maxTimberLen + 200) / 600) * 600,
      colorHex: "#9C6B3B",
      woodGrain: true,
      pricePerStockUnit: 68,
    },
    {
      id: "mat-wall-sip",
      name:
        wallMatType === "masonry"
          ? `${wallT}mm Brick Veneer Masonry Wall`
          : `${wallT}mm Insulated SIP Wall Panel`,
      type: wallMatType,
      thicknessMm: wallT,
      stockWidthMm: 1220,
      stockLengthMm: Math.max(3000, wallH + 200),
      colorHex: wallHex,
      woodGrain: false,
      pricePerStockUnit: wallMatType === "masonry" ? 95 : 138,
    },
    {
      id: "mat-sip-gable",
      name: `${wallT}mm Prefab Gable Truss Wall Panel`,
      type: "sheet",
      thicknessMm: wallT,
      stockWidthMm: gableStockW,
      stockLengthMm: gableStockL,
      colorHex: wallHex,
      woodGrain: false,
      pricePerStockUnit: 220,
    },
    {
      id: "mat-roof-panel",
      name: `${roofT}mm Standing-Seam Insulated Roof Panel`,
      type: "sheet",
      thicknessMm: roofT,
      stockWidthMm: 1220,
      stockLengthMm: roofStockL,
      colorHex: roofHex,
      woodGrain: false,
      pricePerStockUnit: 165,
    },
    {
      id: "mat-window-glass",
      name: "24mm Double-Glazed Architectural Glass",
      type: "glass",
      thicknessMm: 24,
      stockWidthMm: 1200,
      stockLengthMm: 2400,
      colorHex: "#BAE6FD",
      woodGrain: false,
      pricePerStockUnit: 145,
    },
  ];

  const parts: Part[] = [
    {
      id: "foundation-slab",
      label: "Concrete Foundation Slab",
      role: "slab",
      materialId: "mat-concrete-slab",
      shape: "box",
      lengthMm: bodyW,
      widthMm: bodyD,
      thicknessMm: slabT,
      position: [0, slabT / 2, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
  ];

  const postCenterY = slabT + wallH / 2;
  const cornerPosts: Array<[string, string, number, number]> = [
    ["post-fl", "Front-Left Corner Timber Post", -(halfBW - postSize / 2), halfBD - postSize / 2],
    ["post-fr", "Front-Right Corner Timber Post", halfBW - postSize / 2, halfBD - postSize / 2],
    ["post-rl", "Rear-Left Corner Timber Post", -(halfBW - postSize / 2), -(halfBD - postSize / 2)],
    ["post-rr", "Rear-Right Corner Timber Post", halfBW - postSize / 2, -(halfBD - postSize / 2)],
  ];
  for (const [id, label, px, pz] of cornerPosts) {
    parts.push({
      id,
      label,
      role: "column",
      materialId: "mat-timber-post",
      shape: "box",
      lengthMm: wallH,
      widthMm: postSize,
      thicknessMm: postSize,
      position: [px, postCenterY, pz],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 2,
    });
  }

  // Side walls between corner posts (Z = [-halfBD + postSize .. halfBD - postSize])
  const sideClearZ = bodyD - 2 * postSize;
  const nSidePanels = Math.max(3, Math.ceil(sideClearZ / 1120));
  const sideSegZ = Number((sideClearZ / nSidePanels).toFixed(2));
  const sillH = Math.round(wallH * 0.33);
  const headH = Math.round(wallH * 0.17);
  const winH = wallH - sillH - headH;

  for (const side of ["left", "right"] as const) {
    const px = side === "left" ? -(halfBW - wallT / 2) : halfBW - wallT / 2;
    const tag = side === "left" ? "Left" : "Right";

    for (let s = 0; s < nSidePanels; s++) {
      const pz = Number((-sideClearZ / 2 + (s + 0.5) * sideSegZ).toFixed(2));
      const isWindowBay = s > 0 && s < nSidePanels - 1 && s % 2 === 1;
      if (!isWindowBay) {
        parts.push({
          id: `wall-${side}-${s + 1}`,
          label: `${tag} Wall Panel ${s + 1}`,
          role: "wall",
          materialId: "mat-wall-sip",
          shape: "box",
          lengthMm: wallH,
          widthMm: sideSegZ,
          thicknessMm: wallT,
          position: [px, postCenterY, pz],
          rotation: [0, 0, Math.PI / 2],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: 3,
        });
      } else {
        parts.push(
          {
            id: `wall-${side}-sill-${s + 1}`,
            label: `${tag} Window Sill ${s + 1}`,
            role: "wall",
            materialId: "mat-wall-sip",
            shape: "box",
            lengthMm: sillH,
            widthMm: sideSegZ,
            thicknessMm: wallT,
            position: [px, slabT + sillH / 2, pz],
            rotation: [0, 0, Math.PI / 2],
            grainDirection: "none",
            edgeBanding: { top: false, bottom: false, left: false, right: false },
            assemblyStep: 3,
          },
          {
            id: `wall-${side}-head-${s + 1}`,
            label: `${tag} Window Header ${s + 1}`,
            role: "wall",
            materialId: "mat-wall-sip",
            shape: "box",
            lengthMm: headH,
            widthMm: sideSegZ,
            thicknessMm: wallT,
            position: [px, slabT + wallH - headH / 2, pz],
            rotation: [0, 0, Math.PI / 2],
            grainDirection: "none",
            edgeBanding: { top: false, bottom: false, left: false, right: false },
            assemblyStep: 3,
          },
          {
            id: `glass-${side}-${s + 1}`,
            label: `${tag} Panoramic Window ${s + 1}`,
            role: "window",
            materialId: "mat-window-glass",
            shape: "box",
            lengthMm: winH,
            widthMm: sideSegZ,
            thicknessMm: 24,
            position: [px, slabT + sillH + winH / 2, pz],
            rotation: [0, 0, Math.PI / 2],
            grainDirection: "none",
            edgeBanding: { top: false, bottom: false, left: false, right: false },
            assemblyStep: 3,
          }
        );
      }
    }
  }

  // Rear Wall (modular <= 1150mm wide panels between corner posts)
  const frontRearClearX = bodyW - 2 * postSize;
  const nRearPanels = Math.max(2, Math.ceil(frontRearClearX / 1120));
  const rearSegW = Number((frontRearClearX / nRearPanels).toFixed(2));
  for (let r = 0; r < nRearPanels; r++) {
    const px = Number((-frontRearClearX / 2 + (r + 0.5) * rearSegW).toFixed(2));
    parts.push({
      id: `wall-rear-${r + 1}`,
      label: `Rear Wall Panel ${r + 1}`,
      role: "wall",
      materialId: "mat-wall-sip",
      shape: "box",
      lengthMm: rearSegW,
      widthMm: wallH,
      thicknessMm: wallT,
      position: [px, postCenterY, -(halfBD - wallT / 2)],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    });
  }

  // Front Wall with Entry Doorway (900mm) + Flanking Sidelight Windows
  const doorW = Math.min(920, Math.max(760, Math.round(frontRearClearX * 0.25)));
  const doorH = Math.round(wallH * 0.83);
  const doorHeadH = wallH - doorH;
  const sideWingTotal = (frontRearClearX - doorW) / 2;
  const sidelightW = Math.min(600, Math.max(360, Math.round(sideWingTotal * 0.4)));
  const flankW = Number((sideWingTotal - sidelightW).toFixed(2));

  const frontZ = halfBD - wallT / 2;
  if (flankW >= 100) {
    const flankSegs = Math.max(1, Math.ceil(flankW / 1150));
    const segW = Number((flankW / flankSegs).toFixed(2));
    for (let i = 0; i < flankSegs; i++) {
      const xOffset = doorW / 2 + sidelightW + (i + 0.5) * segW;
      parts.push(
        {
          id: `wall-front-flank-l-${i + 1}`,
          label: `Front Left Flank Wall ${i + 1}`,
          role: "wall",
          materialId: "mat-wall-sip",
          shape: "box",
          lengthMm: segW,
          widthMm: wallH,
          thicknessMm: wallT,
          position: [-xOffset, postCenterY, frontZ],
          rotation: [Math.PI / 2, 0, 0],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: 3,
        },
        {
          id: `wall-front-flank-r-${i + 1}`,
          label: `Front Right Flank Wall ${i + 1}`,
          role: "wall",
          materialId: "mat-wall-sip",
          shape: "box",
          lengthMm: segW,
          widthMm: wallH,
          thicknessMm: wallT,
          position: [xOffset, postCenterY, frontZ],
          rotation: [Math.PI / 2, 0, 0],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: 3,
        }
      );
    }
  }

  for (const sTag of ["left", "right"] as const) {
    const sign = sTag === "left" ? -1 : 1;
    const sx = sign * (doorW / 2 + sidelightW / 2);
    parts.push(
      {
        id: `front-sill-${sTag}`,
        label: `Front ${sTag === "left" ? "Left" : "Right"} Sidelight Sill`,
        role: "wall",
        materialId: "mat-wall-sip",
        shape: "box",
        lengthMm: sidelightW,
        widthMm: sillH,
        thicknessMm: wallT,
        position: [sx, slabT + sillH / 2, frontZ],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: `front-head-${sTag}`,
        label: `Front ${sTag === "left" ? "Left" : "Right"} Sidelight Header`,
        role: "wall",
        materialId: "mat-wall-sip",
        shape: "box",
        lengthMm: sidelightW,
        widthMm: headH,
        thicknessMm: wallT,
        position: [sx, slabT + wallH - headH / 2, frontZ],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      },
      {
        id: `front-glass-${sTag}`,
        label: `Front ${sTag === "left" ? "Left" : "Right"} Sidelight Glass`,
        role: "window",
        materialId: "mat-window-glass",
        shape: "box",
        lengthMm: sidelightW,
        widthMm: winH,
        thicknessMm: 24,
        position: [sx, slabT + sillH + winH / 2, frontZ],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 3,
      }
    );
  }

  parts.push(
    {
      id: "front-door-lintel",
      label: "Front Entry Door Header",
      role: "wall",
      materialId: "mat-wall-sip",
      shape: "box",
      lengthMm: doorW,
      widthMm: doorHeadH,
      thicknessMm: wallT,
      position: [0, slabT + doorH + doorHeadH / 2, frontZ],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    },
    {
      id: "front-entry-door",
      label: "Solid Timber Entry Door",
      role: "door",
      materialId: "mat-timber-post",
      shape: "box",
      lengthMm: doorW - 20,
      widthMm: doorH,
      thicknessMm: 60,
      position: [0, slabT + doorH / 2, frontZ - 10],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "width",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 3,
    }
  );

  // Gables + Interior Ridge Post + Ridge Beam
  const gableCenterY = slabT + wallH + gableH / 2;
  parts.push(
    {
      id: "gable-front",
      label: "Front Gable Wall Triangle",
      role: "gable_wall",
      materialId: "mat-sip-gable",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: gableH,
      thicknessMm: wallT,
      position: [0, gableCenterY, frontZ],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    },
    {
      id: "gable-rear",
      label: "Rear Gable Wall Triangle",
      role: "gable_wall",
      materialId: "mat-sip-gable",
      shape: "gable",
      lengthMm: bodyW,
      widthMm: gableH,
      thicknessMm: wallT,
      position: [0, gableCenterY, -frontZ],
      rotation: [Math.PI / 2, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    }
  );

  const ridgeBeamTopY = apexY - 80;
  const ridgeBeamY = ridgeBeamTopY - postSize / 2;
  const ridgeClearZ = bodyD - 2 * wallT;
  const nRidgeSegs = Math.max(1, Math.ceil(ridgeClearZ / 2800));
  const ridgePitchZ = ridgeClearZ / nRidgeSegs;
  const ridgePostH = ridgeBeamTopY - postSize - slabT;

  for (let i = 1; i < nRidgeSegs; i++) {
    const pz = Number((-ridgeClearZ / 2 + i * ridgePitchZ).toFixed(2));
    parts.push({
      id: `ridge-post-${i}`,
      label: `Interior Ridge King Post ${i}`,
      role: "column",
      materialId: "mat-timber-post",
      shape: "box",
      lengthMm: ridgePostH,
      widthMm: postSize,
      thicknessMm: postSize,
      position: [0, slabT + ridgePostH / 2, pz],
      rotation: [0, 0, Math.PI / 2],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    });
  }

  for (let i = 0; i < nRidgeSegs; i++) {
    const startZ = -ridgeClearZ / 2 + i * ridgePitchZ + (i > 0 ? postSize / 2 : 0);
    const endZ = -ridgeClearZ / 2 + (i + 1) * ridgePitchZ - (i < nRidgeSegs - 1 ? postSize / 2 : 0);
    const segLen = Number((endZ - startZ).toFixed(2));
    const midZ = Number(((startZ + endZ) / 2).toFixed(2));
    parts.push({
      id: `ridge-beam-${i + 1}`,
      label: `Glulam Ridge Beam ${i + 1}`,
      role: "ridge_beam",
      materialId: "mat-timber-post",
      shape: "box",
      lengthMm: segLen,
      widthMm: postSize,
      thicknessMm: postSize,
      position: [0, ridgeBeamY, midZ],
      rotation: [0, Math.PI / 2, 0],
      grainDirection: "length",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 4,
    });
  }

  // Modular Standing-Seam Roof Panels
  for (let r = 0; r < nRoofSegs; r++) {
    const pz = Number((-D / 2 + (r + 0.5) * roofSegW).toFixed(2));
    parts.push(
      {
        id: `roof-l-${r + 1}`,
        label: `Left Roof Panel ${r + 1}`,
        role: "roof",
        materialId: "mat-roof-panel",
        shape: "box",
        lengthMm: roofLen,
        widthMm: roofSegW,
        thicknessMm: roofT,
        position: [roofCenterX, roofCenterY, pz],
        rotation: [0, 0, alpha],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 5,
      },
      {
        id: `roof-r-${r + 1}`,
        label: `Right Roof Panel ${r + 1}`,
        role: "roof",
        materialId: "mat-roof-panel",
        shape: "box",
        lengthMm: roofLen,
        widthMm: roofSegW,
        thicknessMm: roofT,
        position: [-roofCenterX, roofCenterY, pz],
        rotation: [0, 0, -alpha],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 5,
      }
    );
  }

  const connections: Connection[] = [
    {
      id: "conn-anchor-bolts",
      partAId: "post-fl",
      partBId: "foundation-slab",
      jointType: "anchor_bolt",
      fastenerSpec: "M16 Galvanized Post Base Anchor Bolt",
      quantity: 16,
      anchorPoints: [
        [-halfBW + postSize / 2, slabT, halfBD - postSize / 2],
        [halfBW - postSize / 2, slabT, halfBD - postSize / 2],
        [-halfBW + postSize / 2, slabT, -(halfBD - postSize / 2)],
        [halfBW - postSize / 2, slabT, -(halfBD - postSize / 2)],
      ],
      notes: "Anchor corner timber posts into cured concrete slab.",
    },
    {
      id: "conn-wall-framing",
      partAId: "wall-rear-1",
      partBId: "post-rl",
      jointType: wallMatType === "masonry" ? "mortar" : "framing_nail",
      fastenerSpec:
        wallMatType === "masonry"
          ? "Type S Structural Mortar + Wall Ties"
          : "90mm Galvanized Framing Nail + Spline",
      quantity: 64,
      anchorPoints: [
        [0, postCenterY, -frontZ],
        [0, postCenterY, frontZ],
        [-halfBW, postCenterY, 0],
        [halfBW, postCenterY, 0],
      ],
      notes: "Secure modular perimeter wall panels between structural corner posts.",
    },
    {
      id: "conn-glazing",
      partAId: "front-glass-left",
      partBId: "front-sill-left",
      jointType: "glazing_seal",
      fastenerSpec: "EPDM Gasket + Structural Silicone Bead",
      quantity: 20,
      anchorPoints: [
        [-(doorW / 2 + sidelightW / 2), slabT + sillH, frontZ],
        [doorW / 2 + sidelightW / 2, slabT + sillH, frontZ],
      ],
      notes: "Seal double-glazed window units inside wall openings.",
    },
    {
      id: "conn-roof-ridge",
      partAId: "roof-l-1",
      partBId: "gable-front",
      jointType: "joist_hanger",
      fastenerSpec: "160mm Structural Roof Lag Screw + Ridge Bracket",
      quantity: nRoofSegs * 8,
      anchorPoints: [
        [0, apexY, frontZ],
        [0, apexY, -frontZ],
      ],
      notes: "Fasten standing-seam insulated roof panels across gables and ridge beam.",
    },
  ];

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: "Cast Reinforced Concrete Slab",
      instruction: `Pour ${bodyW}×${bodyD}×${slabT}mm concrete foundation slab level at y = 0.`,
      partIds: parts.filter((p) => p.assemblyStep === 1).map((p) => p.id),
    },
    {
      stepNumber: 2,
      title: "Erect Corner Structural Timber Posts",
      instruction: "Anchor the four corner glulam posts onto post-base brackets.",
      partIds: parts.filter((p) => p.assemblyStep === 2).map((p) => p.id),
    },
    {
      stepNumber: 3,
      title: "Install Modular Walls, Windows & Entry Door",
      instruction:
        "Erect perimeter wall panels, install double-glazed windows, and hang the timber entry door.",
      partIds: parts.filter((p) => p.assemblyStep === 3).map((p) => p.id),
    },
    {
      stepNumber: 4,
      title: "Set Gables, King Post & Ridge Beam",
      instruction:
        "Mount front and rear gable triangles and frame the interior glulam ridge beam.",
      partIds: parts.filter((p) => p.assemblyStep === 4).map((p) => p.id),
    },
    {
      stepNumber: 5,
      title: "Install Standing-Seam Insulated Roof Panels",
      instruction:
        "Lay left and right roof panels with 300mm overhangs along all four eaves.",
      partIds: parts.filter((p) => p.assemblyStep === 5).map((p) => p.id),
    },
  ];

  return {
    metadata: {
      name: opts.title ?? "Nordic Timber-Frame Gable House",
      description:
        opts.description ??
        `Architectural ${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m × ${(peakY / 1000).toFixed(
          1
        )}m gable cabin house with concrete slab, glulam posts, panoramic double-glazed windows, and standing-seam pitched roof.`,
      category: "building",
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: peakY,
      units: opts.units ?? "m",
      difficulty: "intermediate",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}

export function buildModernBuildingBlueprint(
  opts: DomainBuildOptions & { stories?: number } = {}
): FurnitureBlueprint {
  const W = Math.max(3600, Math.min(18000, Math.round(opts.widthMm ?? 6400)));
  const D = Math.max(3600, Math.min(14000, Math.round(opts.depthMm ?? 5200)));
  const stories = Math.max(1, Math.min(3, Math.round(opts.stories ?? 2)));

  const slabT = 220;
  const colSec = 160;
  const masonryT = colSec;
  const glassT = 24;
  const fasciaT = 24;

  const targetH = opts.heightMm ?? slabT + stories * 2780;
  const storyTotalH = Math.max(2400, Math.round((targetH - slabT) / stories));
  const clearColH = storyTotalH - slabT;
  const actualTotalH = slabT + stories * storyTotalH;

  const colGridW = W - 600;
  const colGridD = D - 600;
  const nColsX = Math.max(3, Math.ceil(colGridW / 3200) + 1);
  const nColsZ = Math.max(2, Math.ceil(colGridD / 4800) + 1);

  const colXs: number[] = [];
  for (let ix = 0; ix < nColsX; ix++) {
    colXs.push(Number((-colGridW / 2 + (colGridW * ix) / (nColsX - 1)).toFixed(2)));
  }
  const colZs: number[] = [];
  for (let iz = 0; iz < nColsZ; iz++) {
    colZs.push(Number((-colGridD / 2 + (colGridD * iz) / (nColsZ - 1)).toFixed(2)));
  }

  const nFasciaSegs = Math.max(2, Math.ceil(W / 2400));
  const fasciaSegLen = Number((W / nFasciaSegs).toFixed(2));
  const fasciaStockL = 2440;
  const brickHex = opts.primaryColorHex ?? "#9A5B47";
  const steelHex = opts.secondaryColorHex ?? "#1E293B";

  const materials: Material[] = [
    {
      id: "mat-concrete-slab",
      name: `${slabT}mm Structural Concrete Floor/Roof Slab`,
      type: "concrete",
      thicknessMm: slabT,
      stockWidthMm: 1000,
      stockLengthMm: 1000,
      colorHex: "#CBD5E1",
      woodGrain: false,
      pricePerStockUnit: 155,
    },
    {
      id: "mat-steel-col",
      name: `HEB ${colSec} Architectural Steel Column`,
      type: "steel_section",
      thicknessMm: colSec,
      stockWidthMm: colSec,
      stockLengthMm: 6000,
      colorHex: steelHex,
      woodGrain: false,
      pricePerStockUnit: 240,
    },
    {
      id: "mat-masonry-brick",
      name: `${masonryT}mm Architectural Brick Core Wall`,
      type: "masonry",
      thicknessMm: masonryT,
      stockWidthMm: 1200,
      stockLengthMm: 2400,
      colorHex: brickHex,
      woodGrain: false,
      pricePerStockUnit: 95,
    },
    {
      id: "mat-curtain-glass",
      name: `${glassT}mm Curtain-Wall Low-E Glass`,
      type: "glass",
      thicknessMm: glassT,
      stockWidthMm: 1200,
      stockLengthMm: Math.max(2600, clearColH + 100),
      colorHex: "#BAE6FD",
      woodGrain: false,
      pricePerStockUnit: 165,
    },
    {
      id: "mat-cedar-fascia",
      name: `${fasciaT}mm Western Red Cedar Fascia`,
      type: "sheet",
      thicknessMm: fasciaT,
      stockWidthMm: 1220,
      stockLengthMm: fasciaStockL,
      colorHex: "#B87A4B",
      woodGrain: true,
      pricePerStockUnit: 112,
    },
  ];

  const parts: Part[] = [
    {
      id: "slab-ground",
      label: "Ground Foundation Slab",
      role: "slab",
      materialId: "mat-concrete-slab",
      shape: "box",
      lengthMm: W,
      widthMm: D,
      thicknessMm: slabT,
      position: [0, slabT / 2, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: 1,
    },
  ];

  const addCurtainBayX = (
    prefix: string,
    labelPrefix: string,
    xStart: number,
    xEnd: number,
    yCenter: number,
    zPos: number,
    h: number,
    step: number,
    skipDoorGap = false
  ) => {
    const clearLen = xEnd - xStart;
    if (clearLen <= 40) return;
    const effectiveStart = skipDoorGap ? xStart + Math.min(920, clearLen * 0.35) : xStart;
    const effLen = xEnd - effectiveStart;
    const panes = Math.max(1, Math.ceil(effLen / 1140));
    const paneW = Number((effLen / panes).toFixed(2));
    for (let i = 0; i < panes; i++) {
      const px = Number((effectiveStart + (i + 0.5) * paneW).toFixed(2));
      parts.push({
        id: `${prefix}-${i + 1}`,
        label: `${labelPrefix} ${i + 1}`,
        role: "window",
        materialId: "mat-curtain-glass",
        shape: "box",
        lengthMm: paneW,
        widthMm: h,
        thicknessMm: glassT,
        position: [px, yCenter, zPos],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: step,
      });
    }
  };

  const addCurtainBayZ = (
    prefix: string,
    labelPrefix: string,
    xPos: number,
    yCenter: number,
    zStart: number,
    zEnd: number,
    h: number,
    step: number
  ) => {
    const clearLen = zEnd - zStart;
    if (clearLen <= 40) return;
    const panes = Math.max(1, Math.ceil(clearLen / 1140));
    const paneW = Number((clearLen / panes).toFixed(2));
    for (let i = 0; i < panes; i++) {
      const pz = Number((zStart + (i + 0.5) * paneW).toFixed(2));
      parts.push({
        id: `${prefix}-${i + 1}`,
        label: `${labelPrefix} ${i + 1}`,
        role: "window",
        materialId: "mat-curtain-glass",
        shape: "box",
        lengthMm: h,
        widthMm: paneW,
        thicknessMm: glassT,
        position: [xPos, yCenter, pz],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: step,
      });
    }
  };

  for (let st = 1; st <= stories; st++) {
    const floorTopY = slabT + (st - 1) * storyTotalH;
    const colCenterY = floorTopY + clearColH / 2;
    const colStep = st === 1 ? 1 : 3;
    const wallStep = st === 1 ? 2 : 4;

    // Columns
    colXs.forEach((cx, ix) => {
      colZs.forEach((cz, iz) => {
        parts.push({
          id: `s${st}-col-${ix + 1}-${iz + 1}`,
          label: `L${st} Steel Column (${ix + 1},${iz + 1})`,
          role: "column",
          materialId: "mat-steel-col",
          shape: "i_beam",
          lengthMm: clearColH,
          widthMm: colSec,
          thicknessMm: colSec,
          position: [cx, colCenterY, cz],
          rotation: [0, 0, Math.PI / 2],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: colStep,
        });
      });
    });

    const frontZ = colZs[colZs.length - 1];
    const rearZ = colZs[0];
    const leftX = colXs[0];
    const rightX = colXs[colXs.length - 1];

    // Rear wall bays (Masonry on all stories)
    for (let ix = 0; ix < colXs.length - 1; ix++) {
      const xA = colXs[ix] + colSec / 2;
      const xB = colXs[ix + 1] - colSec / 2;
      parts.push({
        id: `s${st}-rear-brick-${ix + 1}`,
        label: `L${st} Rear Brick Wall ${ix + 1}`,
        role: "wall",
        materialId: "mat-masonry-brick",
        shape: "box",
        lengthMm: Number((xB - xA).toFixed(2)),
        widthMm: clearColH,
        thicknessMm: masonryT,
        position: [Number(((xA + xB) / 2).toFixed(2)), colCenterY, rearZ],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: wallStep,
      });

      // Front curtain glass bays (skip ground doorway in right-center bay)
      addCurtainBayX(
        `s${st}-front-glass-b${ix + 1}`,
        `L${st} Front Curtain Glass B${ix + 1}`,
        xA,
        xB,
        colCenterY,
        frontZ,
        clearColH,
        wallStep,
        st === 1 && ix === 1
      );
    }

    // Side wall bays
    for (let iz = 0; iz < colZs.length - 1; iz++) {
      const zA = colZs[iz] + colSec / 2;
      const zB = colZs[iz + 1] - colSec / 2;
      const zMid = Number(((zA + zB) / 2).toFixed(2));
      if (st === 1 && iz === 0) {
        // Left side rear half masonry + front half curtain glass
        parts.push({
          id: `s${st}-left-brick-${iz + 1}`,
          label: `L${st} Left Brick Wing`,
          role: "wall",
          materialId: "mat-masonry-brick",
          shape: "box",
          lengthMm: clearColH,
          widthMm: Number((zMid - zA).toFixed(2)),
          thicknessMm: masonryT,
          position: [leftX, colCenterY, Number(((zA + zMid) / 2).toFixed(2))],
          rotation: [0, 0, Math.PI / 2],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: wallStep,
        });
        addCurtainBayZ(
          `s${st}-left-glass-${iz + 1}`,
          `L${st} Left Curtain Glass`,
          leftX,
          colCenterY,
          zMid,
          zB,
          clearColH,
          wallStep
        );
      } else {
        addCurtainBayZ(
          `s${st}-left-glass-${iz + 1}`,
          `L${st} Left Curtain Glass`,
          leftX,
          colCenterY,
          zA,
          zB,
          clearColH,
          wallStep
        );
      }

      if (st >= 2 && iz === 0) {
        parts.push({
          id: `s${st}-right-brick-${iz + 1}`,
          label: `L${st} Right Brick Accent`,
          role: "wall",
          materialId: "mat-masonry-brick",
          shape: "box",
          lengthMm: clearColH,
          widthMm: Number((zMid - zA).toFixed(2)),
          thicknessMm: masonryT,
          position: [rightX, colCenterY, Number(((zA + zMid) / 2).toFixed(2))],
          rotation: [0, 0, Math.PI / 2],
          grainDirection: "none",
          edgeBanding: { top: false, bottom: false, left: false, right: false },
          assemblyStep: wallStep,
        });
        addCurtainBayZ(
          `s${st}-right-glass-${iz + 1}`,
          `L${st} Right Curtain Glass`,
          rightX,
          colCenterY,
          zMid,
          zB,
          clearColH,
          wallStep
        );
      } else {
        addCurtainBayZ(
          `s${st}-right-glass-${iz + 1}`,
          `L${st} Right Curtain Glass`,
          rightX,
          colCenterY,
          zA,
          zB,
          clearColH,
          wallStep
        );
      }
    }

    // Upper Slab (Floor 2..N or Roof) + Modular Cedar Front Fascia (<= 2400mm segments)
    const nextSlabY = floorTopY + clearColH + slabT / 2;
    const isRoof = st === stories;
    const slabStep = st === 1 ? 2 : 4;
    parts.push({
      id: isRoof ? "slab-roof" : `slab-floor-${st + 1}`,
      label: isRoof ? "Cantilevered Concrete Roof Slab" : `Level ${st + 1} Concrete Deck Slab`,
      role: isRoof ? "roof" : "floor_slab",
      materialId: "mat-concrete-slab",
      shape: "box",
      lengthMm: W,
      widthMm: D,
      thicknessMm: slabT,
      position: [0, nextSlabY, 0],
      rotation: [0, 0, 0],
      grainDirection: "none",
      edgeBanding: { top: false, bottom: false, left: false, right: false },
      assemblyStep: slabStep,
    });

    for (let f = 0; f < nFasciaSegs; f++) {
      const fx = Number((-W / 2 + (f + 0.5) * fasciaSegLen).toFixed(2));
      parts.push({
        id: `fascia-s${st}-${f + 1}`,
        label: `${isRoof ? "Roof" : `Level ${st + 1}`} Cedar Fascia ${f + 1}`,
        role: "trim",
        materialId: "mat-cedar-fascia",
        shape: "box",
        lengthMm: fasciaSegLen,
        widthMm: slabT,
        thicknessMm: fasciaT,
        position: [fx, nextSlabY, D / 2 + fasciaT / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "length",
        edgeBanding: {
          top: true,
          bottom: true,
          left: f === 0,
          right: f === nFasciaSegs - 1,
        },
        assemblyStep: slabStep,
      });
    }
  }

  const groundAnchorPts: Array<[number, number, number]> = [];
  for (const cx of colXs) {
    for (const cz of colZs) {
      for (const dx of [-60, 60]) {
        for (const dz of [-60, 60]) {
          groundAnchorPts.push([cx + dx, slabT, cz + dz]);
        }
      }
    }
  }

  const connections: Connection[] = [
    {
      id: "conn-base-plates",
      partAId: "s1-col-1-1",
      partBId: "slab-ground",
      jointType: "base_plate",
      fastenerSpec: "M20 × 260mm Anchor Bolt + Washer + Double Hex Nut",
      quantity: groundAnchorPts.length,
      anchorPoints: groundAnchorPts,
      notes: "Anchor ground-floor steel columns onto concrete foundation slab.",
      fastenerDetail: {
        kind: "anchor_bolt_nut",
        diameterMm: 20,
        lengthMm: 70,
        grade: "ASTM F1554 Gr.55",
        includeNut: true,
        includeWasher: true,
        axis: [0, 1, 0],
        plateSizeMm: [280, 280, 16],
      },
    },
    ...(stories >= 2
      ? [
          {
            id: "conn-upper-col-splices",
            partAId: "s2-col-1-1",
            partBId: "slab-floor-2",
            jointType: "hex_bolt" as const,
            fastenerSpec: "M20 × 180mm ISO 8.8 Column Splice Hex Bolt + 2× Washer + Nut",
            quantity: colXs.length * colZs.length * 4,
            anchorPoints: colXs.flatMap((cx) =>
              colZs.flatMap((cz) => [
                [cx - 45, slabT + storyTotalH + 80, cz] as [number, number, number],
                [cx + 45, slabT + storyTotalH + 80, cz] as [number, number, number],
                [cx - 45, slabT + storyTotalH + 150, cz] as [number, number, number],
                [cx + 45, slabT + storyTotalH + 150, cz] as [number, number, number],
              ])
            ),
            notes: "Bolt upper-level steel columns through floor splice plates.",
            fastenerDetail: {
              kind: "hex_bolt_nut" as const,
              diameterMm: 20,
              lengthMm: colSec + 28,
              grade: "ISO 8.8",
              includeNut: true,
              includeWasher: true,
              axis: [0, 0, 1] as [number, number, number],
            },
          },
        ]
      : []),
    {
      id: "conn-brick-mortar",
      partAId: "s1-rear-brick-1",
      partBId: "slab-ground",
      jointType: "mortar",
      fastenerSpec: "Type S Masonry Mortar + Steel Column Ties",
      quantity: 48 * stories,
      anchorPoints: [[0, slabT + clearColH / 2, colZs[0]]],
      notes: "Lay brick masonry core walls tied to adjacent steel columns.",
    },
    {
      id: "conn-curtain-glazing",
      partAId: "s1-front-glass-b1-1",
      partBId: "slab-ground",
      jointType: "glazing_seal",
      fastenerSpec: "Aluminum Mullion Channel + Structural Silicone",
      quantity: 32 * stories,
      anchorPoints: [[colXs[0] + 600, slabT + clearColH / 2, colZs[colZs.length - 1]]],
      notes: "Set tempered curtain-wall glazing panels into slab channels.",
    },
  ];

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: "Cast Ground Slab & Erect Ground Steel Columns",
      instruction:
        "Pour the ground foundation slab and anchor the wide-flange steel column grid.",
      partIds: parts.filter((p) => p.assemblyStep === 1).map((p) => p.id),
    },
    {
      stepNumber: 2,
      title: "Build Ground Brick Core, Glazing & 2nd Floor Deck",
      instruction:
        "Lay masonry core walls, set panoramic curtain glass, and cast the cantilevered upper slab with cedar fascia.",
      partIds: parts.filter((p) => p.assemblyStep === 2).map((p) => p.id),
    },
  ];
  if (stories >= 2) {
    assemblySteps.push(
      {
        stepNumber: 3,
        title: "Erect Upper-Level Steel Columns",
        instruction: "Splice upper-story steel columns onto the deck grid.",
        partIds: parts.filter((p) => p.assemblyStep === 3).map((p) => p.id),
      },
      {
        stepNumber: 4,
        title: "Complete Upper Envelope & Cantilevered Roof Slab",
        instruction:
          "Finish upper masonry, curtain glazing, cantilevered concrete roof slab, and cedar roof fascia.",
        partIds: parts.filter((p) => p.assemblyStep === 4).map((p) => p.id),
      }
    );
  }

  return {
    metadata: {
      name: opts.title ?? `${stories}-Story Modern Glass & Steel Pavilion`,
      description:
        opts.description ??
        `Contemporary ${stories}-story ${(W / 1000).toFixed(1)}m × ${(D / 1000).toFixed(1)}m × ${(
          actualTotalH / 1000
        ).toFixed(
          1
        )}m architectural building combining concrete floor slabs, wide-flange steel columns, brick core walls, low-E curtain glazing, and cedar fascia trim.`,
      category: "building",
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: actualTotalH,
      units: opts.units ?? "m",
      difficulty: "advanced",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}
