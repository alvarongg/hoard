import { describe, expect, it } from "vitest";
import { customMaintenanceTypes, maintenanceTypeLabel, resolveMaintenanceType } from "./maintenanceTypes";

describe("maintenanceTypes", () => {
  it("resolves the stored legacy text 'Cambio de pila' to its key", () => {
    expect(resolveMaintenanceType("Cambio de pila")).toBe("battery_change");
    expect(resolveMaintenanceType("lubricación")).toBe("lubrication");
    expect(resolveMaintenanceType("Cambiar correa")).toBeNull();
  });

  it("drops existing values already covered by a fixed suggestion", () => {
    expect(customMaintenanceTypes(["Cambio de pila", "Cambiar correa", "cleaning"])).toEqual(["Cambiar correa"]);
  });

  it("labels keys through i18n and custom text as is", () => {
    const t = ((k: string) => `T:${k}`) as never;
    expect(maintenanceTypeLabel(t, "cleaning")).toBe("T:maintenance.types.cleaning");
    expect(maintenanceTypeLabel(t, "Cambiar correa")).toBe("Cambiar correa");
  });
});
