// Canonical row shapes for building a BOM's materials/operations, shared by
// the Production BOM module (BOM.tsx) and the Inventory Item Creation
// wizard (MRPPlannerTab.tsx) so both use the exact same editor UI/behavior.

export type NewMaterialRow = {
  tempId: string;
  component: string;
  description: string;
  uom: string;
  quantity: number;
  scrap_percent: number;
  stock: number;
  // The component's item_type from the Inventory master (e.g. "Product",
  // "Manufacturing Component (MC)") at the time it was added — carried
  // through to bom_components.type so the BOM tree can badge/icon it
  // correctly even when the component has no BOM of its own yet.
  item_type?: string | null;
};

export type NewOperationRow = {
  tempId: string;
  operation_seq: number;
  operation_code: string;
  department: string;
  work_center: string;
  setup_time: number;
  run_time: number;
  labor_cost: number;
  qc_required: boolean;
};

// Deliberately has no "machine"/"resource" field — Work Center is defined
// on the BOM, the specific Machine/Resource is assigned later at Job /
// Shop Floor execution.
export type OperationMasterRow = {
  operation_name: string;
  department: string;
};

export type InventoryItemOption = {
  item_code: string;
  item_name: string;
  item_type?: string | null;
  quantity_on_hand?: number | null;
  uom?: string | null;
};

// Imperative handle exposed by BomMaterialsEditor/BomOperationsEditor so a
// parent's Save handler can commit whatever is sitting in the "Add
// Material"/"Add Operation" picker fields but wasn't explicitly added via
// "Add Row" — without this, a filled-in-but-not-added row is silently
// discarded when the surrounding dialog saves. Returns the up-to-date rows
// array (including the just-committed row, if any) so the caller can use
// it immediately rather than waiting on the next render's state — calling
// onRowsChange alone wouldn't be visible in the same synchronous handler.
export type PendingRowEditorHandle<T> = {
  flushPending: () => T[];
};
