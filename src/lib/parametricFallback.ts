import {
  buildGableHouseBlueprint,
  buildModernBuildingBlueprint,
  buildPaperCottageBlueprint,
  buildPaperLanternBlueprint,
  buildSteelPortalFrameBlueprint,
} from "@/lib/domainGenerators";
import { getPresetBlueprint } from "@/lib/presets";
import type {
  AssemblyStep,
  BuildCategory,
  Connection,
  FurnitureBlueprint,
  Material,
  Part,
  PresetKey,
  ScaleAnchor,
} from "@/types/furniture";

interface MaterialPresetSpec {
  name: string;
  colorHex: string;
  backColorHex: string;
  pricePerSheet: number;
  woodGrain: boolean;
}

const MATERIAL_STYLES: Array<{ keywords: string[]; spec: MaterialPresetSpec }> = [
  {
    keywords: ["marine", "okoume"],
    spec: {
      name: "Okoume Marine Plywood",
      colorHex: "#C48F65",
      backColorHex: "#B57F56",
      pricePerSheet: 128,
      woodGrain: true,
    },
  },
  {
    keywords: ["walnut"],
    spec: {
      name: "American Walnut Veneer Plywood",
      colorHex: "#7C5338",
      backColorHex: "#6B442C",
      pricePerSheet: 132,
      woodGrain: true,
    },
  },
  {
    keywords: ["oak", "white oak"],
    spec: {
      name: "White Oak Veneer Plywood",
      colorHex: "#C99E67",
      backColorHex: "#B88C54",
      pricePerSheet: 118,
      woodGrain: true,
    },
  },
  {
    keywords: ["maple"],
    spec: {
      name: "Natural Maple Plywood",
      colorHex: "#E6CEA8",
      backColorHex: "#DEC49A",
      pricePerSheet: 92,
      woodGrain: true,
    },
  },
  {
    keywords: ["mdf", "matte", "painted", "white", "charcoal", "black"],
    spec: {
      name: "Moisture-Resistant MDF",
      colorHex: "#D6D1C7",
      backColorHex: "#C7C1B6",
      pricePerSheet: 58,
      woodGrain: false,
    },
  },
  {
    keywords: ["birch", "baltic"],
    spec: {
      name: "Baltic Birch Plywood",
      colorHex: "#DEC29B",
      backColorHex: "#D1B388",
      pricePerSheet: 84,
      woodGrain: true,
    },
  },
];

function toMm(value: number, unitRaw: string): number {
  const u = unitRaw.toLowerCase();
  if (u === "cm") return Math.round(value * 10);
  if (u === "m") return Math.round(value * 1000);
  if (u === "ft" || u === "feet" || u === "foot" || u === "'") {
    return Math.round(value * 304.8);
  }
  if (u === "in" || u === "inch" || u === "inches" || u === '"') {
    return Math.round(value * 25.4);
  }
  return Math.round(value);
}

function archetypeFromBlueprint(current: FurnitureBlueprint): PresetKey {
  const n = current.metadata.name.toLowerCase();
  const cat = current.metadata.category;
  if (n.includes("lantern") || n.includes("shoji")) return "paper_lantern";
  if (n.includes("paper") || cat === "paper_craft") return "paper_cottage";
  if (
    n.includes("portal") ||
    n.includes("warehouse") ||
    n.includes("steel frame") ||
    cat === "steel_structure"
  ) {
    return "steel_portal_frame";
  }
  if (n.includes("pavilion") || n.includes("modern") || n.includes("glass")) {
    return "modern_glass_pavilion";
  }
  if (n.includes("gable") || n.includes("cabin") || n.includes("house") || cat === "building") {
    return "timber_cabin_house";
  }
  if (n.includes("desk")) return "study_desk";
  if (n.includes("tv") || n.includes("console")) return "tv_console";
  if (n.includes("nightstand") || n.includes("bedside")) return "bedside_table";
  if (n.includes("cabinet") || n.includes("credenza")) return "storage_cabinet";
  return "bookshelf";
}

function detectArchetype(
  prompt: string,
  current?: FurnitureBlueprint,
  categoryHint?: BuildCategory,
  mode: "generate" | "refine" = "generate"
): PresetKey {
  const p = prompt.toLowerCase();

  // 1. Paper Craft explicit matches (before general "cottage"/"house")
  if (
    /\b(papercraft|paper[- ]craft|cardstock|origami|kirigami|paper house|paper cottage|paper lantern|paper model|paperfold|cardboard)\b/.test(
      p
    )
  ) {
    if (/\b(lantern|lamp|prism|tower|pagoda|shoji)\b/.test(p)) {
      return "paper_lantern";
    }
    return "paper_cottage";
  }

  // 2. Structural Steel Frame explicit matches (kept distinct from steel furniture legs)
  if (
    /\b(steel frame|portal frame|i-beam|i beam|ibeam|wide[- ]flange|warehouse|hangar|industrial hall|steel truss|structural steel|steel structure|steel hall|steel building|steel bay|steel warehouse|steel barn|steel shed|steel workshop|steel canopy|gusset plate|base plate|anchor bolt|portal bay)\b/.test(
      p
    ) ||
    (/\b(rivet|riveted|rivets|hex bolt|hex bolts|self-drilling screw)\b/.test(p) &&
      /\b(steel|frame|beam|column|truss|structure|hall|shed|warehouse|portal)\b/.test(p))
  ) {
    return "steel_portal_frame";
  }

  // 3. Multi-story / Modern Glass / Commercial Buildings
  if (
    /\b(modern building|modern house|glass pavilion|glass house|office building|apartment|commercial building|skyscraper|multi[- ]story|multistory|two[- ]story|three[- ]story|\d+[-\s]*(?:story|stories|storey|floors?)|concrete frame|curtain wall|pavilion|villa)\b/.test(
      p
    )
  ) {
    return "modern_glass_pavilion";
  }

  // 4. Gable Houses / Cabins / Sheds
  if (
    /\b(gable house|gable cabin|cabin|cottage|house|home|tiny home|tiny house|bungalow|chalet|a[- ]frame|pitched roof|shed|barn|gazebo)\b/.test(
      p
    )
  ) {
    return "timber_cabin_house";
  }

  // 5. Furniture archetypes
  if (/\b(desk|workstation|writing table|study table|workbench)\b/.test(p)) {
    return "study_desk";
  }
  if (/\b(tv|console|media|entertainment)\b/.test(p)) {
    return "tv_console";
  }
  if (/\b(nightstand|bedside|end table|side table)\b/.test(p)) {
    return "bedside_table";
  }
  if (/\b(cabinet|credenza|sideboard|buffet|cupboard)\b/.test(p)) {
    return "storage_cabinet";
  }
  if (/\b(bookshelf|bookcase|shelving|shelf unit|etagere)\b/.test(p)) {
    return "bookshelf";
  }

  // In refine mode, preserve existing blueprint archetype unless prompt explicitly switched
  if (mode === "refine" && current) {
    return archetypeFromBlueprint(current);
  }

  if (categoryHint === "paper_craft") {
    return /\b(lantern|lamp|prism|tower|pagoda|shoji)\b/.test(p)
      ? "paper_lantern"
      : "paper_cottage";
  }
  if (categoryHint === "steel_structure") {
    return "steel_portal_frame";
  }
  if (categoryHint === "building") {
    return /\b(modern|glass|story|floors?|office|pavilion|concrete)\b/.test(p)
      ? "modern_glass_pavilion"
      : "timber_cabin_house";
  }
  if (current && mode !== "generate") {
    return archetypeFromBlueprint(current);
  }
  if (categoryHint === "general") {
    return "steel_portal_frame";
  }
  if (current) {
    return archetypeFromBlueprint(current);
  }
  return "bookshelf";
}

function parseDimensionFromPrompt(
  prompt: string,
  axisWords: string[]
): number | undefined {
  const joined = axisWords.join("|");
  // e.g., "160cm wide", "width 1400mm", "width: 120cm", "1600 mm wide", "8m wide"
  const afterRegex = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|ft|feet|foot|'|in|inch|inches|")\\s*(?:${joined})\\b`,
    "i"
  );
  const afterMatch = prompt.match(afterRegex);
  if (afterMatch) {
    return toMm(parseFloat(afterMatch[1]), afterMatch[2]);
  }
  const beforeRegex = new RegExp(
    `\\b(?:${joined})\\s*(?:of|:|=|is)?\\s*(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|ft|feet|foot|'|in|inch|inches|")`,
    "i"
  );
  const beforeMatch = prompt.match(beforeRegex);
  if (beforeMatch) {
    return toMm(parseFloat(beforeMatch[1]), beforeMatch[2]);
  }
  return undefined;
}

function parseTripleDimensions(prompt: string): {
  widthMm?: number;
  depthMm?: number;
  heightMm?: number;
} {
  const m = prompt.match(
    /(\d+(?:\.\d+)?)\s*(mm|cm|m|ft|feet|foot|in|inch|inches)?\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|ft|feet|foot|in|inch|inches)?(?:\s*[x×*]\s*(\d+(?:\.\d+)?)\s*(mm|cm|m|ft|feet|foot|in|inch|inches)?)?/i
  );
  if (!m) return {};
  const unit3 = m[6];
  const unit2 = m[4] ?? unit3;
  const unit1 = m[2] ?? unit2;
  if (!unit1 && !unit2 && !unit3) return {};
  const u1 = unit1 ?? "mm";
  const u2 = unit2 ?? u1;
  const widthMm = toMm(parseFloat(m[1]), u1);
  const depthMm = toMm(parseFloat(m[3]), u2);
  const heightMm = m[5] ? toMm(parseFloat(m[5]), unit3 ?? u2) : undefined;
  return { widthMm, depthMm, heightMm };
}

function parseStories(
  prompt: string,
  currentStories?: number,
  mode: "generate" | "refine" = "generate"
): number | undefined {
  if (
    mode === "refine" &&
    /\b(?:add|build)\s+(?:a\s+)?(?:second|2nd|extra|another)\s+(?:floor|story|storey|level)\b/i.test(
      prompt
    )
  ) {
    if (/\b(?:second|2nd)\b/i.test(prompt) && (currentStories ?? 1) < 2) {
      return 2;
    }
    return Math.min(3, (currentStories ?? 1) + 1);
  }
  const m = prompt.match(
    /\b(\d+|single|one|double|two|triple|three|four)\s*[-\s]*(?:story|stories|storey|storeys|floor|floors|levels?)\b/i
  );
  if (!m) return undefined;
  const raw = m[1].toLowerCase();
  const wordMap: Record<string, number> = {
    single: 1,
    one: 1,
    double: 2,
    two: 2,
    triple: 3,
    three: 3,
    four: 4,
  };
  const val = wordMap[raw] ?? parseInt(raw, 10);
  if (!Number.isFinite(val)) return undefined;
  return Math.max(1, Math.min(3, val));
}

function parseBays(
  prompt: string,
  currentBays?: number,
  mode: "generate" | "refine" = "generate"
): number | undefined {
  if (
    mode === "refine" &&
    /\b(?:add|extra|another|more)\s+(?:a\s+)?bay\b/i.test(prompt)
  ) {
    return Math.min(8, (currentBays ?? 2) + 1);
  }
  const m = prompt.match(/\b(\d+)\s*[-\s]*bays?\b/i);
  if (!m) return undefined;
  const val = parseInt(m[1], 10);
  if (!Number.isFinite(val)) return undefined;
  return Math.max(1, Math.min(8, val));
}

function detectFastenerStyle(
  prompt: string,
  current?: FurnitureBlueprint,
  mode: "generate" | "refine" = "generate"
): "hybrid" | "bolted" | "riveted" {
  const p = prompt.toLowerCase();
  const hasRivet = /\brivet(?:ed|s)?\b/.test(p);
  const hasBoltedOnly =
    /\b(all bolted|bolted only|bolts only|fully bolted|hex bolt(?:s|ed)?)\b/.test(p) &&
    !hasRivet &&
    !/\bhybrid\b/.test(p);
  if (hasRivet && !/\b(hybrid|bolt(?:ed|s)?\s*(?:and|&|\+)\s*rivet)\b/.test(p)) {
    return "riveted";
  }
  if (hasBoltedOnly) {
    return "bolted";
  }
  if (mode === "refine" && current?.metadata.category === "steel_structure" && !/\bhybrid\b/.test(p)) {
    const rivets = current.connections.filter((c) => c.jointType === "rivet").length;
    const hexBolts = current.connections.filter((c) => c.jointType === "hex_bolt").length;
    if (rivets === 0 && hexBolts > 0) return "bolted";
    if (rivets > 0 && hexBolts === 0) return "riveted";
  }
  return "hybrid";
}

function parseDeltaFromPrompt(prompt: string, positiveWords: string[], negativeWords: string[]): number {
  for (const w of positiveWords) {
    const m = prompt.match(
      new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|ft|feet|foot|in|inch|inches)\\s*${w}\\b`, "i")
    );
    if (m) return toMm(parseFloat(m[1]), m[2]);
  }
  for (const w of negativeWords) {
    const m = prompt.match(
      new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(mm|cm|m|ft|feet|foot|in|inch|inches)\\s*${w}\\b`, "i")
    );
    if (m) return -toMm(parseFloat(m[1]), m[2]);
  }
  return 0;
}

function parseThickness(prompt: string): number | undefined {
  const mmMatch = prompt.match(/(\d+(?:\.\d+)?)\s*mm\b/i);
  if (mmMatch) {
    const val = parseFloat(mmMatch[1]);
    if (val >= 6 && val <= 50) return Math.round(val);
  }
  if (/3\/4\s*(?:in|inch)/i.test(prompt)) return 18;
  if (/1\/2\s*(?:in|inch)/i.test(prompt)) return 12;
  if (/1\s*(?:in|inch)/i.test(prompt)) return 24;
  return undefined;
}

function detectMaterialStyle(prompt: string): MaterialPresetSpec | undefined {
  const lower = prompt.toLowerCase();
  for (const entry of MATERIAL_STYLES) {
    if (entry.keywords.some((k) => lower.includes(k))) {
      return entry.spec;
    }
  }
  return undefined;
}

function buildCaseworkFurniture(opts: {
  archetype: PresetKey;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  thicknessMm: number;
  dividerCount: number;
  shelfLevels: number;
  includeLegs: boolean;
  legHeightMm: number;
  includeBackPanel: boolean;
  materialSpec: MaterialPresetSpec;
  title: string;
  description: string;
  inferredScaleNote?: string;
}): FurnitureBlueprint {
  const W = Math.max(320, Math.round(opts.widthMm));
  const D = Math.max(240, Math.round(opts.depthMm));
  const H = Math.max(360, Math.round(opts.heightMm));
  const T = Math.max(9, Math.min(32, Math.round(opts.thicknessMm)));
  const backT = 6;
  const backOffset = opts.includeBackPanel ? backT : 0;

  const sheetMat: Material = {
    id: "mat-main-sheet",
    name: `${T}mm ${opts.materialSpec.name}`,
    type: "sheet",
    thicknessMm: T,
    stockWidthMm: 1220,
    stockLengthMm: 2440,
    colorHex: opts.materialSpec.colorHex,
    woodGrain: opts.materialSpec.woodGrain,
    pricePerStockUnit: opts.materialSpec.pricePerSheet,
  };

  const materials: Material[] = [sheetMat];
  if (opts.includeBackPanel) {
    materials.push({
      id: "mat-back-sheet",
      name: `6mm ${opts.materialSpec.name} Back`,
      type: "sheet",
      thicknessMm: backT,
      stockWidthMm: 1220,
      stockLengthMm: 2440,
      colorHex: opts.materialSpec.backColorHex,
      woodGrain: opts.materialSpec.woodGrain,
      pricePerStockUnit: 42,
    });
  }

  const parts: Part[] = [];
  const connections: Connection[] = [];
  const step1Ids: string[] = [];
  const step2Ids: string[] = [];
  const step3Ids: string[] = [];
  const step4Ids: string[] = [];

  let caseBottomY = 0;

  if (opts.includeLegs && opts.legHeightMm >= 80) {
    const legH = Math.min(opts.legHeightMm, Math.round(H * 0.4));
    const legSize = 36;
    materials.push({
      id: "mat-leg-lumber",
      name: `${legSize}×${legSize}mm Solid Hardwood Frame`,
      type: "lumber",
      thicknessMm: legSize,
      stockWidthMm: legSize,
      stockLengthMm: 2400,
      colorHex: opts.materialSpec.backColorHex,
      woodGrain: true,
      pricePerStockUnit: 38,
    });

    const legInsetX = Math.min(40, Math.round(W * 0.05));
    const legInsetZ = Math.min(30, Math.round(D * 0.08));
    const lx = W / 2 - legInsetX - legSize / 2;
    const lz = D / 2 - legInsetZ - legSize / 2;

    const legCoords: Array<{ id: string; label: string; x: number; z: number }> = [
      { id: "leg-fl", label: "Front-Left Leg", x: -lx, z: lz },
      { id: "leg-rl", label: "Rear-Left Leg", x: -lx, z: -lz },
      { id: "leg-fr", label: "Front-Right Leg", x: lx, z: lz },
      { id: "leg-rr", label: "Rear-Right Leg", x: lx, z: -lz },
    ];

    for (const lc of legCoords) {
      parts.push({
        id: lc.id,
        label: lc.label,
        role: "leg",
        materialId: "mat-leg-lumber",
        lengthMm: legH,
        widthMm: legSize,
        thicknessMm: legSize,
        position: [lc.x, legH / 2, lc.z],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      });
      step1Ids.push(lc.id);
    }

    const apronY = legH - legSize / 2;
    const fbApronLen = Math.max(60, 2 * lx - legSize);
    const sideApronLen = Math.max(60, 2 * lz - legSize);

    parts.push(
      {
        id: "apron-front",
        label: "Front Base Apron Rail",
        role: "apron",
        materialId: "mat-leg-lumber",
        lengthMm: fbApronLen,
        widthMm: legSize,
        thicknessMm: legSize,
        position: [0, apronY, lz],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "apron-rear",
        label: "Rear Base Apron Rail",
        role: "apron",
        materialId: "mat-leg-lumber",
        lengthMm: fbApronLen,
        widthMm: legSize,
        thicknessMm: legSize,
        position: [0, apronY, -lz],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "apron-left",
        label: "Left Base Side Rail",
        role: "apron",
        materialId: "mat-leg-lumber",
        lengthMm: sideApronLen,
        widthMm: legSize,
        thicknessMm: legSize,
        position: [-lx, apronY, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "apron-right",
        label: "Right Base Side Rail",
        role: "apron",
        materialId: "mat-leg-lumber",
        lengthMm: sideApronLen,
        widthMm: legSize,
        thicknessMm: legSize,
        position: [lx, apronY, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      }
    );
    step1Ids.push("apron-front", "apron-rear", "apron-left", "apron-right");

    connections.push({
      id: "conn-base-frame",
      partAId: "apron-front",
      partBId: "leg-fl",
      jointType: "wood_dowel",
      fastenerSpec: "8×40mm Hardwood Dowel + Glue",
      quantity: 16,
      anchorPoints: [
        [-lx + legSize / 2, apronY, lz],
        [lx - legSize / 2, apronY, lz],
        [-lx + legSize / 2, apronY, -lz],
        [lx - legSize / 2, apronY, -lz],
      ],
      notes: "Join base legs and perimeter apron rails into a level stand.",
    });

    caseBottomY = legH;
  } else {
    // Plinth base with full-height outer sides
    const plinthH = 65;
    const innerW = W - 2 * T;
    const sideH = H - T;

    parts.push(
      {
        id: "left-side",
        label: "Left Outer Side Panel",
        role: "left_side",
        materialId: "mat-main-sheet",
        lengthMm: sideH,
        widthMm: D,
        thicknessMm: T,
        position: [-(W / 2 - T / 2), sideH / 2, 0],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 1,
      },
      {
        id: "right-side",
        label: "Right Outer Side Panel",
        role: "right_side",
        materialId: "mat-main-sheet",
        lengthMm: sideH,
        widthMm: D,
        thicknessMm: T,
        position: [W / 2 - T / 2, sideH / 2, 0],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 1,
      },
      {
        id: "plinth-front",
        label: "Front Toe-Kick Plinth",
        role: "plinth_front",
        materialId: "mat-main-sheet",
        lengthMm: innerW,
        widthMm: plinthH,
        thicknessMm: T,
        position: [0, plinthH / 2, D / 2 - 24 - T / 2],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "plinth-rear",
        label: "Rear Support Plinth",
        role: "plinth_rear",
        materialId: "mat-main-sheet",
        lengthMm: innerW,
        widthMm: plinthH,
        thicknessMm: T,
        position: [0, plinthH / 2, -(D / 2 - 12 - T / 2)],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      }
    );
    step1Ids.push("left-side", "right-side", "plinth-front", "plinth-rear");
    caseBottomY = plinthH;
  }

  // Casework decks & sides
  const innerW = W - 2 * T;
  const innerD = D - backOffset;
  const innerZ = backOffset / 2;

  if (opts.includeLegs && opts.legHeightMm >= 80) {
    const deckBottomTopY = caseBottomY + T;
    const sideH = H - caseBottomY - 2 * T;
    const sideCenterY = deckBottomTopY + sideH / 2;

    parts.push(
      {
        id: "bottom-panel",
        label: "Bottom Carcass Deck",
        role: "bottom_panel",
        materialId: "mat-main-sheet",
        lengthMm: W,
        widthMm: D,
        thicknessMm: T,
        position: [0, caseBottomY + T / 2, 0],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: true, bottom: false, left: true, right: true },
        assemblyStep: 2,
      },
      {
        id: "left-side",
        label: "Left Carcass Side",
        role: "left_side",
        materialId: "mat-main-sheet",
        lengthMm: sideH,
        widthMm: D,
        thicknessMm: T,
        position: [-(W / 2 - T / 2), sideCenterY, 0],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "width",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 2,
      },
      {
        id: "right-side",
        label: "Right Carcass Side",
        role: "right_side",
        materialId: "mat-main-sheet",
        lengthMm: sideH,
        widthMm: D,
        thicknessMm: T,
        position: [W / 2 - T / 2, sideCenterY, 0],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "width",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 2,
      }
    );
    step2Ids.push("bottom-panel", "left-side", "right-side");

    // Auto-enforce safe span divider count for current thickness
    const maxSafeSpan = T <= 12.5 ? 580 : 880;
    const minDividersNeeded = Math.max(0, Math.ceil(innerW / maxSafeSpan) - 1);
    const numDividers = Math.max(opts.dividerCount, minDividersNeeded);
    const bayCount = numDividers + 1;
    const bayClearW = (innerW - numDividers * T) / bayCount;

    const divCentersX: number[] = [];
    for (let d = 1; d <= numDividers; d++) {
      const cx = -innerW / 2 + d * bayClearW + (d - 0.5) * T;
      divCentersX.push(cx);
      const divId = `divider-${d}`;
      parts.push({
        id: divId,
        label: numDividers === 1 ? "Center Vertical Divider" : `Vertical Divider ${d}`,
        role: "divider",
        materialId: "mat-main-sheet",
        lengthMm: sideH,
        widthMm: innerD,
        thicknessMm: T,
        position: [cx, sideCenterY, innerZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "width",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 2,
      });
      step2Ids.push(divId);
    }

    // Shelves inside each bay
    const boundaries = [-innerW / 2, ...divCentersX.flatMap((c) => [c - T / 2, c + T / 2]), innerW / 2];
    const clearH = sideH;
    for (let s = 1; s <= opts.shelfLevels; s++) {
      const shelfY = deckBottomTopY + (clearH * s) / (opts.shelfLevels + 1);
      for (let b = 0; b < bayCount; b++) {
        const xStart = boundaries[b * 2];
        const xEnd = boundaries[b * 2 + 1];
        const bayW = Number((xEnd - xStart).toFixed(2));
        const bayCenterX = Number(((xStart + xEnd) / 2).toFixed(2));
        const shelfId = `shelf-b${b + 1}-l${s}`;
        parts.push({
          id: shelfId,
          label: bayCount > 1 ? `Bay ${b + 1} Shelf ${s}` : `Shelf ${s}`,
          role: "shelf",
          materialId: "mat-main-sheet",
          lengthMm: bayW,
          widthMm: innerD,
          thicknessMm: T,
          position: [bayCenterX, shelfY, innerZ],
          rotation: [0, 0, 0],
          grainDirection: "length",
          edgeBanding: { top: true, bottom: false, left: false, right: false },
          assemblyStep: 3,
        });
        step3Ids.push(shelfId);
      }
    }

    parts.push({
      id: "top-panel",
      label: "Full-Width Top Panel",
      role: "top_panel",
      materialId: "mat-main-sheet",
      lengthMm: W,
      widthMm: D,
      thicknessMm: T,
      position: [0, H - T / 2, 0],
      rotation: [0, 0, 0],
      grainDirection: "length",
      edgeBanding: { top: true, bottom: true, left: true, right: true },
      assemblyStep: 4,
    });
    step4Ids.push("top-panel");

    if (opts.includeBackPanel) {
      parts.push({
        id: "back-panel",
        label: "6mm Recessed Back Panel",
        role: "back_panel",
        materialId: "mat-back-sheet",
        lengthMm: innerW,
        widthMm: sideH,
        thicknessMm: backT,
        position: [0, sideCenterY, -(D / 2 - backT / 2)],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 4,
      });
      step4Ids.push("back-panel");
    }

    connections.push(
      {
        id: "conn-carcass-walls",
        partAId: "left-side",
        partBId: "bottom-panel",
        jointType: "wood_dowel",
        fastenerSpec: "8×40mm Hardwood Dowel",
        quantity: (2 + numDividers) * 4,
        anchorPoints: [
          [-(W / 2 - T / 2), deckBottomTopY, 0],
          [W / 2 - T / 2, deckBottomTopY, 0],
          ...divCentersX.map((cx) => [cx, deckBottomTopY, 0] as [number, number, number]),
        ],
        notes: "Mount side uprights and dividers onto bottom deck.",
      },
      {
        id: "conn-top-cap",
        partAId: "top-panel",
        partBId: "right-side",
        jointType: "cam_lock",
        fastenerSpec: "15mm Cam Lock + Dowel Pin",
        quantity: (2 + numDividers) * 4,
        anchorPoints: [
          [-(W / 2 - T / 2), H - T, 0],
          [W / 2 - T / 2, H - T, 0],
        ],
        notes: "Lock top deck across uprights and dividers.",
      }
    );
  } else {
    // Full-height side walls + bottom deck sitting on plinth + full-width top panel
    const deckY = caseBottomY + T / 2;
    const deckTopY = caseBottomY + T;
    const clearH = H - T - deckTopY;
    const divCenterY = deckTopY + clearH / 2;

    parts.push(
      {
        id: "bottom-panel",
        label: "Bottom Carcass Deck",
        role: "bottom_panel",
        materialId: "mat-main-sheet",
        lengthMm: innerW,
        widthMm: innerD,
        thicknessMm: T,
        position: [0, deckY, innerZ],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: true, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: "top-panel",
        label: "Full-Width Top Crown",
        role: "top_panel",
        materialId: "mat-main-sheet",
        lengthMm: W,
        widthMm: D,
        thicknessMm: T,
        position: [0, H - T / 2, 0],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: true, bottom: true, left: true, right: true },
        assemblyStep: 4,
      }
    );
    step2Ids.push("bottom-panel");
    step4Ids.push("top-panel");

    const maxSafeSpan = T <= 12.5 ? 580 : 880;
    const minDividersNeeded = Math.max(0, Math.ceil(innerW / maxSafeSpan) - 1);
    const numDividers = Math.max(opts.dividerCount, minDividersNeeded);
    const bayCount = numDividers + 1;
    const bayClearW = (innerW - numDividers * T) / bayCount;

    const divCentersX: number[] = [];
    for (let d = 1; d <= numDividers; d++) {
      const cx = -innerW / 2 + d * bayClearW + (d - 0.5) * T;
      divCentersX.push(cx);
      const divId = `divider-${d}`;
      parts.push({
        id: divId,
        label: numDividers === 1 ? "Center Vertical Divider" : `Vertical Divider ${d}`,
        role: "divider",
        materialId: "mat-main-sheet",
        lengthMm: clearH,
        widthMm: innerD,
        thicknessMm: T,
        position: [cx, divCenterY, innerZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: true },
        assemblyStep: 2,
      });
      step2Ids.push(divId);
    }

    const boundaries = [-innerW / 2, ...divCentersX.flatMap((c) => [c - T / 2, c + T / 2]), innerW / 2];
    for (let s = 1; s <= opts.shelfLevels; s++) {
      const shelfY = deckTopY + (clearH * s) / (opts.shelfLevels + 1);
      for (let b = 0; b < bayCount; b++) {
        const xStart = boundaries[b * 2];
        const xEnd = boundaries[b * 2 + 1];
        const bayW = Number((xEnd - xStart).toFixed(2));
        const bayCenterX = Number(((xStart + xEnd) / 2).toFixed(2));
        const shelfId = `shelf-b${b + 1}-l${s}`;
        parts.push({
          id: shelfId,
          label: bayCount > 1 ? `Bay ${b + 1} Shelf ${s}` : `Shelf ${s}`,
          role: "shelf",
          materialId: "mat-main-sheet",
          lengthMm: bayW,
          widthMm: innerD,
          thicknessMm: T,
          position: [bayCenterX, shelfY, innerZ],
          rotation: [0, 0, 0],
          grainDirection: "length",
          edgeBanding: { top: true, bottom: false, left: false, right: false },
          assemblyStep: 3,
        });
        step3Ids.push(shelfId);
      }
    }

    if (opts.includeBackPanel) {
      const backH = H - T - caseBottomY;
      parts.push({
        id: "back-panel",
        label: "6mm Recessed Back Panel",
        role: "back_panel",
        materialId: "mat-back-sheet",
        lengthMm: innerW,
        widthMm: backH,
        thicknessMm: backT,
        position: [0, caseBottomY + backH / 2, -(D / 2 - backT / 2)],
        rotation: [Math.PI / 2, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 4,
      });
      step4Ids.push("back-panel");
    }

    connections.push(
      {
        id: "conn-plinth",
        partAId: "plinth-front",
        partBId: "left-side",
        jointType: "pocket_screw",
        fastenerSpec: "32mm #8 Coarse Pocket Screw",
        quantity: 8,
        anchorPoints: [
          [-(W / 2 - T), 32, D / 2 - 24 - T / 2],
          [W / 2 - T, 32, D / 2 - 24 - T / 2],
        ],
        notes: "Fasten toe-kick plinths between side uprights.",
      },
      {
        id: "conn-shelves",
        partAId: "bottom-panel",
        partBId: "left-side",
        jointType: "wood_dowel",
        fastenerSpec: "8×40mm Hardwood Dowel",
        quantity: 12 + opts.shelfLevels * bayCount * 4,
        anchorPoints: [
          [-(W / 2 - T), deckY, 0],
          [W / 2 - T, deckY, 0],
        ],
        notes: "Dowel bottom deck, dividers, and shelves squarely into uprights.",
      }
    );
  }

  const assemblySteps: AssemblyStep[] = [
    {
      stepNumber: 1,
      title: opts.includeLegs ? "Assemble Leg Base Stand" : "Frame Outer Sides & Base Plinth",
      instruction: opts.includeLegs
        ? "Join the four legs and base apron rails into a level stand."
        : "Stand outer carcass walls and attach front and rear toe-kick plinths.",
      partIds: step1Ids,
    },
    {
      stepNumber: 2,
      title: "Install Bottom Deck & Vertical Dividers",
      instruction: "Lock the bottom deck and interior dividers square to the carcass.",
      partIds: step2Ids,
    },
  ];
  if (step3Ids.length > 0) {
    assemblySteps.push({
      stepNumber: 3,
      title: "Mount Interior Shelves",
      instruction: "Install horizontal bay shelves evenly between uprights and dividers.",
      partIds: step3Ids,
    });
  }
  assemblySteps.push({
    stepNumber: step3Ids.length > 0 ? 4 : 3,
    title: "Secure Top Panel & Back Bracing",
    instruction: "Fasten the full-width top panel and square the carcass with the 6mm back panel.",
    partIds: step4Ids,
  });

  // Normalize assemblyStep numbers on parts if step 3 was empty
  if (step3Ids.length === 0) {
    for (const p of parts) {
      if (p.assemblyStep === 4) p.assemblyStep = 3;
    }
  }

  return {
    metadata: {
      name: opts.title,
      description: opts.description,
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: H,
      units: "mm",
      difficulty: W > 1400 || opts.dividerCount > 1 ? "intermediate" : "beginner",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials,
    parts,
    connections,
    assemblySteps,
  };
}

function buildDeskFurniture(opts: {
  widthMm: number;
  depthMm: number;
  heightMm: number;
  topThicknessMm: number;
  materialSpec: MaterialPresetSpec;
  title: string;
  description: string;
  inferredScaleNote?: string;
}): FurnitureBlueprint {
  const W = Math.max(800, Math.round(opts.widthMm));
  const D = Math.max(450, Math.round(opts.depthMm));
  const H = Math.max(600, Math.round(opts.heightMm));
  const T = Math.max(18, Math.min(36, Math.round(opts.topThicknessMm)));
  const tube = 40;
  const legH = H - T;
  const insetX = 20;
  const insetZ = 25;
  const legX = W / 2 - insetX - tube / 2;
  const legZ = D / 2 - insetZ - tube / 2;
  const apronLen = Math.max(200, 2 * legX - tube);
  const sideRailLen = Math.max(150, 2 * legZ - tube);
  const apronY = legH - tube / 2;

  return {
    metadata: {
      name: opts.title,
      description: opts.description,
      overallWidthMm: W,
      overallDepthMm: D,
      overallHeightMm: H,
      units: "mm",
      difficulty: "beginner",
      ...(opts.inferredScaleNote ? { inferredScaleNote: opts.inferredScaleNote } : {}),
    },
    materials: [
      {
        id: "mat-desk-top",
        name: `${T}mm ${opts.materialSpec.name}`,
        type: "sheet",
        thicknessMm: T,
        stockWidthMm: 1220,
        stockLengthMm: 2440,
        colorHex: opts.materialSpec.colorHex,
        woodGrain: opts.materialSpec.woodGrain,
        pricePerStockUnit: opts.materialSpec.pricePerSheet,
      },
      {
        id: "mat-steel-40",
        name: "40×40mm Matte Black Steel Square Tube",
        type: "metal_tube",
        thicknessMm: tube,
        stockWidthMm: tube,
        stockLengthMm: 3000,
        colorHex: "#27272A",
        woodGrain: false,
        pricePerStockUnit: 34,
      },
    ],
    parts: [
      {
        id: "leg-fl",
        label: "Front-Left Steel Leg",
        role: "leg",
        materialId: "mat-steel-40",
        lengthMm: legH,
        widthMm: tube,
        thicknessMm: tube,
        position: [-legX, legH / 2, legZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "leg-rl",
        label: "Rear-Left Steel Leg",
        role: "leg",
        materialId: "mat-steel-40",
        lengthMm: legH,
        widthMm: tube,
        thicknessMm: tube,
        position: [-legX, legH / 2, -legZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "leg-fr",
        label: "Front-Right Steel Leg",
        role: "leg",
        materialId: "mat-steel-40",
        lengthMm: legH,
        widthMm: tube,
        thicknessMm: tube,
        position: [legX, legH / 2, legZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "leg-rr",
        label: "Rear-Right Steel Leg",
        role: "leg",
        materialId: "mat-steel-40",
        lengthMm: legH,
        widthMm: tube,
        thicknessMm: tube,
        position: [legX, legH / 2, -legZ],
        rotation: [0, 0, Math.PI / 2],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "side-rail-left",
        label: "Left Top Side Rail",
        role: "side_rail",
        materialId: "mat-steel-40",
        lengthMm: sideRailLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [-legX, apronY, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "side-rail-right",
        label: "Right Top Side Rail",
        role: "side_rail",
        materialId: "mat-steel-40",
        lengthMm: sideRailLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [legX, apronY, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "stretcher-left",
        label: "Left Lower Side Stretcher",
        role: "stretcher",
        materialId: "mat-steel-40",
        lengthMm: sideRailLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [-legX, 140, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "stretcher-right",
        label: "Right Lower Side Stretcher",
        role: "stretcher",
        materialId: "mat-steel-40",
        lengthMm: sideRailLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [legX, 140, 0],
        rotation: [0, Math.PI / 2, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 1,
      },
      {
        id: "apron-front",
        label: "Front Longitudinal Steel Apron",
        role: "apron",
        materialId: "mat-steel-40",
        lengthMm: apronLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [0, apronY, legZ],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: "apron-rear",
        label: "Rear Longitudinal Steel Apron",
        role: "apron",
        materialId: "mat-steel-40",
        lengthMm: apronLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [0, apronY, -legZ],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: "crossbar-rear",
        label: "Rear Lower Crossbar",
        role: "stretcher",
        materialId: "mat-steel-40",
        lengthMm: apronLen,
        widthMm: tube,
        thicknessMm: tube,
        position: [0, 140, -legZ],
        rotation: [0, 0, 0],
        grainDirection: "none",
        edgeBanding: { top: false, bottom: false, left: false, right: false },
        assemblyStep: 2,
      },
      {
        id: "desktop",
        label: `${T}mm Desktop Surface`,
        role: "top_panel",
        materialId: "mat-desk-top",
        lengthMm: W,
        widthMm: D,
        thicknessMm: T,
        position: [0, H - T / 2, 0],
        rotation: [0, 0, 0],
        grainDirection: "length",
        edgeBanding: { top: true, bottom: true, left: true, right: true },
        assemblyStep: 3,
      },
    ],
    connections: [
      {
        id: "conn-steel-frame",
        partAId: "apron-front",
        partBId: "leg-fl",
        jointType: "l_bracket",
        fastenerSpec: "M8 Corner Gusset Bracket + Bolts",
        quantity: 20,
        anchorPoints: [
          [-legX + tube / 2, apronY, legZ],
          [legX - tube / 2, apronY, legZ],
          [-legX + tube / 2, apronY, -legZ],
          [legX - tube / 2, apronY, -legZ],
        ],
        notes: "Bolt or weld steel H-frames and longitudinal aprons square.",
      },
      {
        id: "conn-desktop",
        partAId: "desktop",
        partBId: "apron-front",
        jointType: "butt_screw",
        fastenerSpec: "30mm #10 Pan-Head Wood Screw",
        quantity: 10,
        anchorPoints: [
          [-apronLen * 0.35, legH, legZ],
          [apronLen * 0.35, legH, legZ],
          [-apronLen * 0.35, legH, -legZ],
          [apronLen * 0.35, legH, -legZ],
        ],
        notes: "Fasten desktop up through pre-drilled steel apron mounting holes.",
      },
    ],
    assemblySteps: [
      {
        stepNumber: 1,
        title: "Assemble Steel Side H-Frames",
        instruction: "Join legs with top side rails and lower stretchers.",
        partIds: [
          "leg-fl",
          "leg-rl",
          "leg-fr",
          "leg-rr",
          "side-rail-left",
          "side-rail-right",
          "stretcher-left",
          "stretcher-right",
        ],
      },
      {
        stepNumber: 2,
        title: "Connect Longitudinal Steel Aprons",
        instruction: "Bolt front apron, rear apron, and rear crossbar between end frames.",
        partIds: ["apron-front", "apron-rear", "crossbar-rear"],
      },
      {
        stepNumber: 3,
        title: "Mount Desktop Panel",
        instruction: "Center the plywood desktop over the steel frame and secure from beneath.",
        partIds: ["desktop"],
      },
    ],
  };
}

export function generateOrRefineLocalParametric(params: {
  prompt: string;
  mode: "generate" | "refine";
  currentBlueprint?: FurnitureBlueprint;
  hasImage?: boolean;
  scaleAnchor?: ScaleAnchor;
  categoryHint?: BuildCategory;
}): FurnitureBlueprint {
  const prompt = params.prompt.trim();
  const lower = prompt.toLowerCase();
  const archetype = detectArchetype(
    prompt,
    params.currentBlueprint,
    params.categoryHint,
    params.mode
  );

  // Base defaults per archetype
  const base =
    params.mode === "refine" && params.currentBlueprint
      ? params.currentBlueprint
      : getPresetBlueprint(archetype);

  const curW = base.metadata.overallWidthMm;
  const curD = base.metadata.overallDepthMm;
  const curH = base.metadata.overallHeightMm;

  const deltaW = parseDeltaFromPrompt(prompt, ["wider", "longer"], ["narrower", "shorter width"]);
  const deltaD = parseDeltaFromPrompt(prompt, ["deeper"], ["shallower"]);
  const deltaH = parseDeltaFromPrompt(prompt, ["taller", "higher"], ["shorter", "lower"]);

  const triple = parseTripleDimensions(prompt);
  const explicitW = parseDimensionFromPrompt(prompt, ["wide", "width", "w", "span"]) ?? triple.widthMm;
  const explicitD =
    parseDimensionFromPrompt(prompt, ["deep", "depth", "d", "long", "length"]) ?? triple.depthMm;
  const explicitH = parseDimensionFromPrompt(prompt, ["tall", "high", "height", "h"]) ?? triple.heightMm;

  const isPaperCraft = archetype === "paper_cottage" || archetype === "paper_lantern";
  const isSteelStructure = archetype === "steel_portal_frame";
  const isBuilding = archetype === "timber_cabin_house" || archetype === "modern_glass_pavilion";

  const clampDim = (val: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Math.round(val)));

  const widthMm = isPaperCraft
    ? params.scaleAnchor?.widthMm ?? clampDim(explicitW ?? curW + deltaW, 80, 700)
    : isSteelStructure || isBuilding
    ? params.scaleAnchor?.widthMm ?? clampDim(explicitW ?? curW + deltaW, 2400, 28000)
    : params.scaleAnchor?.widthMm ?? explicitW ?? Math.max(350, curW + deltaW);

  const depthMm = isPaperCraft
    ? params.scaleAnchor?.depthMm ?? clampDim(explicitD ?? curD + deltaD, 80, 700)
    : isSteelStructure || isBuilding
    ? params.scaleAnchor?.depthMm ?? clampDim(explicitD ?? curD + deltaD, 2400, 28000)
    : params.scaleAnchor?.depthMm ?? explicitD ?? Math.max(250, curD + deltaD);

  const heightMm = isPaperCraft
    ? params.scaleAnchor?.heightMm ?? clampDim(explicitH ?? curH + deltaH, 80, 700)
    : isSteelStructure || isBuilding
    ? params.scaleAnchor?.heightMm ?? clampDim(explicitH ?? curH + deltaH, 2200, 24000)
    : params.scaleAnchor?.heightMm ?? explicitH ?? Math.max(360, curH + deltaH);

  let inferredScaleNote: string | undefined;
  if (params.hasImage) {
    const anchored: string[] = [];
    if (params.scaleAnchor?.widthMm) anchored.push(`width ${params.scaleAnchor.widthMm}mm`);
    if (params.scaleAnchor?.depthMm) anchored.push(`depth ${params.scaleAnchor.depthMm}mm`);
    if (params.scaleAnchor?.heightMm) anchored.push(`height ${params.scaleAnchor.heightMm}mm`);

    if (anchored.length === 3) {
      inferredScaleNote = `Scaled directly to user-provided anchors (${widthMm} × ${depthMm} × ${heightMm} mm).`;
    } else {
      const defaultsNote =
        archetype === "paper_cottage"
          ? "desktop 300gsm cardstock craft scale (~180×140×210mm)"
          : archetype === "paper_lantern"
          ? "tabletop shoji paper lantern scale (~110×110×210mm)"
          : archetype === "steel_portal_frame"
          ? "industrial steel portal frame bay geometry (~6m×8m×4.8m)"
          : archetype === "timber_cabin_house"
          ? "architectural residential cabin proportions (~4.2m×5.4m×4.1m)"
          : archetype === "modern_glass_pavilion"
          ? "modern multi-story structural bay proportions (~6.4m×5.2m)"
          : archetype === "study_desk"
          ? "standard ergonomic desk height (750mm) and workspace depth (650mm)"
          : archetype === "tv_console"
          ? "standard low media console height (520mm) and component depth (420mm)"
          : archetype === "bedside_table"
          ? "standard nightstand height (550mm) and bedside footprint (480×400mm)"
          : archetype === "storage_cabinet"
          ? "counter-height credenza proportions (900mm tall, 450mm deep)"
          : "standard bookshelf depth (300mm) and vertical proportions";
      inferredScaleNote =
        anchored.length > 0
          ? `Applied user scale anchor (${anchored.join(", ")}) and inferred remaining dimensions using ${defaultsNote}.`
          : `Inferred proportions from reference image (${widthMm} × ${depthMm} × ${heightMm} mm) based on ${defaultsNote}.`;
    }
  }

  // Dispatch non-furniture domains cleanly
  const paperUnit = /\bcm\b/i.test(prompt) ? "cm" : "mm";
  const archUnit = /\b(ft|feet|foot)\b/i.test(prompt) ? "ft" : "m";

  if (archetype === "paper_cottage") {
    return buildPaperCottageBlueprint({
      widthMm,
      depthMm,
      heightMm,
      units: paperUnit,
      title: params.mode === "refine" && base.metadata.name ? base.metadata.name : undefined,
      inferredScaleNote,
    });
  }

  if (archetype === "paper_lantern") {
    return buildPaperLanternBlueprint({
      widthMm,
      depthMm,
      heightMm,
      units: paperUnit,
      title: params.mode === "refine" && base.metadata.name ? base.metadata.name : undefined,
      inferredScaleNote,
    });
  }

  if (archetype === "steel_portal_frame") {
    const colZs = new Set(
      base.parts
        .filter((p) => p.id.startsWith("col-l-"))
        .map((p) => Math.round(p.position[2]))
    );
    const existingBays = colZs.size >= 2 ? colZs.size - 1 : undefined;
    const bays = parseBays(prompt, existingBays, params.mode);
    const fastenerStyle = detectFastenerStyle(prompt, base, params.mode);
    return buildSteelPortalFrameBlueprint({
      widthMm,
      depthMm,
      heightMm,
      bays,
      fastenerStyle,
      units: archUnit,
      title:
        params.mode === "refine" && base.metadata.name && !/rivet|bolt/i.test(lower)
          ? base.metadata.name
          : undefined,
      inferredScaleNote,
    });
  }

  if (archetype === "timber_cabin_house") {
    const hasMasonryBase = base.materials.some((m) => m.type === "masonry");
    const wallType = /\b(brick|masonry|stone|block|stucco)\b/i.test(lower)
      ? "masonry"
      : params.mode === "refine" &&
        hasMasonryBase &&
        !/\b(timber|wood|cladding)\b/i.test(lower)
      ? "masonry"
      : "sheet";
    return buildGableHouseBlueprint({
      widthMm,
      depthMm,
      heightMm,
      wallType,
      units: archUnit,
      title: params.mode === "refine" && base.metadata.name ? base.metadata.name : undefined,
      inferredScaleNote,
    });
  }

  if (archetype === "modern_glass_pavilion") {
    const slabCount = base.parts.filter((p) => p.id.startsWith("slab-")).length;
    const existingStories = slabCount >= 2 ? slabCount - 1 : 2;
    const stories = parseStories(prompt, existingStories, params.mode);
    const hasExplicitH =
      Boolean(params.scaleAnchor?.heightMm) || explicitH !== undefined || deltaH !== 0;
    const targetHeightMm =
      hasExplicitH || stories === undefined || stories === existingStories
        ? heightMm
        : undefined;
    return buildModernBuildingBlueprint({
      widthMm,
      depthMm,
      heightMm: targetHeightMm,
      stories: stories ?? existingStories,
      units: archUnit,
      title:
        params.mode === "refine" && base.metadata.name && stories === undefined
          ? base.metadata.name
          : undefined,
      inferredScaleNote,
    });
  }

  const currentPrimarySheet = base.materials.find((m) => m.type === "sheet");
  const parsedThickness = parseThickness(prompt);
  const thicknessMm = parsedThickness ?? currentPrimarySheet?.thicknessMm ?? 18;

  const parsedStyle = detectMaterialStyle(prompt);
  const materialSpec: MaterialPresetSpec = parsedStyle ?? {
    name: currentPrimarySheet?.name.replace(/^\d+mm\s+/i, "") || "Baltic Birch Plywood",
    colorHex: currentPrimarySheet?.colorHex || "#DEC29B",
    backColorHex: "#C7A67A",
    pricePerSheet: currentPrimarySheet?.pricePerStockUnit ?? 92,
    woodGrain: currentPrimarySheet?.woodGrain ?? true,
  };

  if (archetype === "study_desk") {
    return buildDeskFurniture({
      widthMm,
      depthMm,
      heightMm,
      topThicknessMm: parsedThickness ?? 24,
      materialSpec,
      title:
        params.mode === "refine"
          ? `${base.metadata.name}`
          : `Custom ${materialSpec.name.split(" ")[0]} Study Desk`,
      description: `Parametric ${widthMm}×${depthMm}×${heightMm}mm writing desk with ${parsedThickness ?? 24}mm top and 40×40mm steel tube leg frame.`,
      inferredScaleNote,
    });
  }

  // Casework builds (bookshelf, tv_console, bedside_table, storage_cabinet)
  const existingDividers = base.parts.filter((p) => p.role === "divider").length;
  let dividerCount = existingDividers;
  if (/add.*divider|middle divider|center divider|extra divider/i.test(lower)) {
    dividerCount = Math.max(1, existingDividers + (params.mode === "refine" ? 1 : 0));
  } else if (/no divider|remove divider/i.test(lower)) {
    dividerCount = 0;
  }

  const existingShelfYs = new Set(
    base.parts.filter((p) => p.role === "shelf").map((p) => Math.round(p.position[1]))
  );
  let shelfLevels =
    existingShelfYs.size > 0
      ? existingShelfYs.size
      : archetype === "bookshelf"
      ? 4
      : archetype === "storage_cabinet"
      ? 2
      : 1;

  const shelfMatch = prompt.match(/(\d+)\s*(?:shelves|tiers|levels)/i);
  if (shelfMatch) {
    shelfLevels = Math.max(1, Math.min(7, parseInt(shelfMatch[1], 10)));
  } else if (/add.*shelf|extra shelf|another shelf/i.test(lower)) {
    shelfLevels = Math.min(7, shelfLevels + 1);
  }

  const hasLegsInBase = base.parts.some((p) => p.role === "leg");
  const includeLegs =
    /with legs|on legs|raised legs/i.test(lower) ||
    (hasLegsInBase && !/plinth|no legs|floor standing/i.test(lower));

  const legHeightMm =
    archetype === "tv_console" ? 160 : archetype === "bedside_table" ? 150 : 140;

  const includeBackPanel = !/no back|open back|without back|backless/i.test(lower);

  const labelByType: Record<string, string> = {
    bookshelf: `Custom ${shelfLevels + 1}-Tier Bookshelf`,
    study_desk: "Custom Study Desk",
    tv_console: `Custom ${dividerCount + 1}-Bay TV Console`,
    bedside_table: "Custom Bedside Nightstand",
    storage_cabinet: `Custom ${dividerCount + 1}-Bay Storage Credenza`,
  };

  const notes: string[] = [];
  if (/remove doors|no doors|without doors|open/i.test(lower)) {
    notes.push("open-front bay layout without doors");
  }

  return buildCaseworkFurniture({
    archetype,
    widthMm,
    depthMm,
    heightMm,
    thicknessMm,
    dividerCount,
    shelfLevels,
    includeLegs,
    legHeightMm,
    includeBackPanel,
    materialSpec,
    title:
      params.mode === "refine" && base.metadata.name
        ? base.metadata.name
        : labelByType[archetype] ?? "Custom Parametric Build",
    description: `Parametric ${widthMm}×${depthMm}×${heightMm}mm ${archetype.replace("_", " ")} built in ${thicknessMm}mm ${materialSpec.name}${
      notes.length > 0 ? ` (${notes.join(", ")})` : ""
    }.`,
    inferredScaleNote,
  });
}
