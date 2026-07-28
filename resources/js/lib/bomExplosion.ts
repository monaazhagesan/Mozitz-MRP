import axios from "axios";

export type ExplodedMaterial = {
  component: string;
  description: string;
  uom: string;
  // Quantity of this leaf material needed per 1 unit of the item passed
  // into explodeBomToMaterials — the caller multiplies by job/produce qty.
  quantityPerUnit: number;
  basis?: string;
  yieldPercent?: number;
  scrapPercent?: number;
};

// Recursively walks a product's BOM and returns only the leaf-level Raw
// Material / Consumable requirements, with quantities multiplied through
// every intermediate Manufacturing Component level. Used by job creation
// (JobCardDialog, Planning) so a job for a multi-level product (Product
// -> Manufacturing Component -> Raw Material/Consumable) reserves/
// displays the actual purchasable materials instead of stopping at the
// first level of sub-assemblies.
//
// Once the top-level product itself is Active, its components all flow
// through regardless of each sub-assembly's own status — a Manufacturing
// Component's BOM being Draft doesn't block or hide its materials here;
// the caller is responsible for requiring the *root* item's BOM to be
// Active before calling this at all.
// A component only counts as an expandable sub-assembly if it's a type
// that's actually manufactured (Product / Manufacturing Component) — same
// rule the BOM tree view uses. Without this, a Raw Material/Consumable
// that has a stray BOM header of its own (bad import/test data — some
// exist in this app referencing themselves as their own "component" with
// a different qty/uom) would get explored as if it were a sub-assembly,
// silently replacing its correct required quantity with whatever bogus
// figure sits on that stray header.
const isSubAssemblyType = (type: string | null | undefined) =>
  ["product", "manufacturing component (mc)"].includes((type || "").trim().toLowerCase());

// Prefer the Active revision if one exists; otherwise fall back to the
// most recently created one (Draft or otherwise), matching the BOM page's
// own tree view, which never gates sub-assembly lookup on status.
async function resolveBomHeader(itemCode: string): Promise<any | null> {
  const headerRes = await axios.get("/api/bom-headers", {
    params: { item_code: itemCode },
  });
  const headers: any[] = headerRes.data?.data || headerRes.data || [];
  if (!headers.length) return null;
  return (
    headers.find((h) => (h.status || "").toLowerCase() === "active") ||
    [...headers].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0]
  );
}

export async function explodeBomToMaterials(
  itemCode: string,
  visitedBomIds: Set<string> = new Set()
): Promise<ExplodedMaterial[]> {
  const bomHeader = await resolveBomHeader(itemCode);

  // No BOM of its own, not actually a manufacturable type, or a cyclic
  // reference caught here — this item is a leaf as far as explosion is
  // concerned, nothing more to expand.
  if (!bomHeader || visitedBomIds.has(bomHeader.id) || !isSubAssemblyType(bomHeader.item_type)) {
    return [];
  }
  const nextVisited = new Set(visitedBomIds).add(bomHeader.id);

  const compRes = await axios.get("/api/bom-components", {
    params: { bom_id: bomHeader.id, sort: "item_seq:asc" },
  });
  const rows = compRes.data?.data || compRes.data || [];

  const flattened: ExplodedMaterial[] = [];

  for (const row of rows) {
    const qtyPerParent = Number(row.quantity) || 0;
    const scrapMultiplier = 1 + (Number(row.scrap_percent) || 0) / 100;
    const effectiveQty = qtyPerParent * scrapMultiplier;

    const subMaterials = await explodeBomToMaterials(row.component, nextVisited);

    if (subMaterials.length === 0) {
      flattened.push({
        component: row.component,
        description: row.description,
        uom: row.uom,
        quantityPerUnit: effectiveQty,
        basis: row.basis,
        yieldPercent: row.yield_percent,
        scrapPercent: row.scrap_percent,
      });
    } else {
      subMaterials.forEach((m) => {
        flattened.push({ ...m, quantityPerUnit: m.quantityPerUnit * effectiveQty });
      });
    }
  }

  // Merge duplicate leaf materials (same raw material pulled in by more
  // than one sub-assembly) into a single combined-quantity row.
  const merged = new Map<string, ExplodedMaterial>();
  for (const m of flattened) {
    const existing = merged.get(m.component);
    if (existing) {
      existing.quantityPerUnit += m.quantityPerUnit;
    } else {
      merged.set(m.component, { ...m });
    }
  }
  return Array.from(merged.values());
}

export type ExplodedRow = ExplodedMaterial & { isSubAssembly: boolean };

// Like explodeBomToMaterials, but keeps each Manufacturing Component as
// its own informational row instead of collapsing it away — followed
// immediately by its own exploded materials. Used where a job's
// Components/Quantities display should show the full multi-level
// structure (which sub-assembly each material belongs to), while
// explodeBomToMaterials remains the one that feeds stock reservation
// (only real materials should ever be reserved, never a sub-assembly).
export async function explodeBomWithSubAssemblies(
  itemCode: string,
  visitedBomIds: Set<string> = new Set()
): Promise<ExplodedRow[]> {
  const bomHeader = await resolveBomHeader(itemCode);
  if (!bomHeader || visitedBomIds.has(bomHeader.id) || !isSubAssemblyType(bomHeader.item_type)) {
    return [];
  }
  const nextVisited = new Set(visitedBomIds).add(bomHeader.id);

  const compRes = await axios.get("/api/bom-components", {
    params: { bom_id: bomHeader.id, sort: "item_seq:asc" },
  });
  const rows = compRes.data?.data || compRes.data || [];

  const result: ExplodedRow[] = [];

  for (const row of rows) {
    const qtyPerParent = Number(row.quantity) || 0;
    const scrapMultiplier = 1 + (Number(row.scrap_percent) || 0) / 100;
    const effectiveQty = qtyPerParent * scrapMultiplier;

    const subHeader = await resolveBomHeader(row.component);
    const isSub = !!subHeader && !nextVisited.has(subHeader.id) && isSubAssemblyType(subHeader.item_type);

    if (isSub) {
      result.push({
        component: row.component,
        description: row.description,
        uom: row.uom,
        quantityPerUnit: effectiveQty,
        isSubAssembly: true,
      });
      const children = await explodeBomWithSubAssemblies(row.component, nextVisited);
      children.forEach((c) => result.push({ ...c, quantityPerUnit: c.quantityPerUnit * effectiveQty }));
    } else {
      result.push({
        component: row.component,
        description: row.description,
        uom: row.uom,
        quantityPerUnit: effectiveQty,
        isSubAssembly: false,
        basis: row.basis,
        yieldPercent: row.yield_percent,
        scrapPercent: row.scrap_percent,
      });
    }
  }

  return result;
}
