import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  bulkReturnShowGarmentsPg,
  checkoutGarmentPg,
  createEquipmentPg,
  createGarmentPg,
  deleteEquipmentPg,
  deleteGarmentPg,
  getCheckoutPickerOptionsPg,
  getEquipmentBySkuPg,
  getGarmentBySkuPg,
  listEquipmentPg,
  listGarmentsPg,
  updateEquipmentStatusPg,
  updateGarmentPg,
} from "../../app/lib/db/wardrobe-academy-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org" };
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Peter Pan", status: "Active" };
const basePerson = { id: 10, baserowId: 100, organizationId: 1, fullName: "Taylor Brooks", firstName: "Taylor", lastName: "Brooks" };
const baseGarment = {
  id: 5,
  organizationId: 1,
  sku: "DRES-001",
  category: "Dress",
  status: "Available",
  assignedProductionId: 20,
  assignedPersonId: 10,
  updatedAt: new Date("2026-06-01T12:00:00Z"),
};
const baseEquip = {
  id: 8,
  organizationId: 1,
  department: "Sound",
  sku: "SND-001",
  name: "Shure Mic",
  status: "Available",
  assignedProductionId: 20,
  assignedPersonId: 10,
};

test("garment list, get, checkout, bulkReturn, create, update, delete", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await listGarmentsPg("missing"), []);
  assert.equal(await getGarmentBySkuPg("missing", "DRES-001"), null);
  assert.equal((await checkoutGarmentPg("missing", 5, { status: "Checked Out" })).success, false);
  assert.equal((await bulkReturnShowGarmentsPg("missing", 200)).success, false);
  assert.equal((await createGarmentPg("missing", { category: "Dress" })).success, false);
  assert.equal((await updateGarmentPg("missing", 5, { category: "Coat" })).success, false);
  assert.equal((await deleteGarmentPg("missing", 5)).success, false);
  restoreCache();

  restoreCache = installDbCache(
    {
      organizations: [baseOrg],
      productions: [baseProd],
      people: [basePerson],
      garment_inventory: [baseGarment],
    },
    {
      delete: () => ({
        where: () => ({
          returning: async () => [{ id: 5 }],
        }),
      }),
    }
  );

  const list = await listGarmentsPg("demo-org");
  assert.equal(list.length, 1);
  assert.equal(list[0].sku, "DRES-001");

  assert.equal(await getGarmentBySkuPg("demo-org", "   "), null);
  const byQr = await getGarmentBySkuPg("demo-org", "openbackstage://demo-org/garment/DRES-001");
  assert.ok(byQr);
  assert.equal(byQr.sku, "DRES-001");

  const checkedOut = await checkoutGarmentPg("demo-org", 5, { status: "Checked Out", productionId: 200, personId: 100 });
  assert.equal(checkedOut.success, true);

  const returned = await checkoutGarmentPg("demo-org", 5, { status: "Available" });
  assert.equal(returned.success, true);

  const bulk = await bulkReturnShowGarmentsPg("demo-org", 200);
  assert.equal(bulk.success, true);

  // Duplicate SKU fails
  assert.equal((await createGarmentPg("demo-org", { sku: "DRES-001" })).success, false);

  // Auto-generated SKU succeeds
  const created = await createGarmentPg("demo-org", { category: "Coat", binLocation: "Bin B", notes: "Wool" });
  assert.equal(created.success, true);

  const updated = await updateGarmentPg("demo-org", 5, { category: "Gown", binLocation: "Rack 2" });
  assert.equal(updated.success, true);

  const deleted = await deleteGarmentPg("demo-org", 5);
  assert.equal(deleted.success, true);
});

test("equipment list, get, create, status update, delete, and checkout picker", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.deepEqual(await listEquipmentPg("missing"), []);
  assert.equal(await getEquipmentBySkuPg("missing", "SND-001"), null);
  assert.deepEqual(await getCheckoutPickerOptionsPg("missing"), { productions: [], people: [] });
  assert.equal((await createEquipmentPg("missing", { department: "Sound", name: "Mic" })).success, false);
  assert.equal((await updateEquipmentStatusPg("missing", 8, "Checked Out")).success, false);
  assert.equal((await deleteEquipmentPg("missing", 8)).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    people: [basePerson],
    tech_equipment: [baseEquip],
  });

  const list = await listEquipmentPg("demo-org");
  assert.equal(list.length, 1);
  assert.equal(list[0].sku, "SND-001");

  assert.equal(await getEquipmentBySkuPg("demo-org", ""), null);
  const byQr = await getEquipmentBySkuPg("demo-org", "openbackstage://demo-org/equipment/SND-001");
  assert.ok(byQr);

  const picker = await getCheckoutPickerOptionsPg("demo-org");
  assert.equal(picker.productions.length, 1);
  assert.equal(picker.people.length, 1);

  // Duplicate SKU fails
  assert.equal((await createEquipmentPg("demo-org", { department: "Sound", sku: "SND-001", name: "Dup" })).success, false);

  // Auto-generated SKU for Lighting, Video, Stage
  assert.equal((await createEquipmentPg("demo-org", { department: "Lighting", name: "Par Can" })).success, true);
  assert.equal((await createEquipmentPg("demo-org", { department: "Video", name: "Camera" })).success, true);
  assert.equal((await createEquipmentPg("demo-org", { department: "Stage", name: "Riser" })).success, true);

  assert.equal((await updateEquipmentStatusPg("demo-org", 8, "Checked Out", "Booth", { productionId: 200, personId: 100 })).success, true);
  assert.equal((await updateEquipmentStatusPg("demo-org", 8, "Available")).success, true);
  assert.equal((await updateEquipmentStatusPg("demo-org", 8, "Maintenance", "Shop", { clearAssignment: true })).success, true);

  assert.equal((await deleteEquipmentPg("demo-org", 8)).success, true);
});
