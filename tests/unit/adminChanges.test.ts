import { describe, expect, it } from "vitest";
import {
  changeError, deepEqual, diffFields, inverseChange, isClosedMoney, pathError, projectChange, projectOfPath,
} from "@/lib/admin/changes";
import { adminLevelOf, atLeast, can } from "@/lib/admin/levels";

describe("niveles de admin", () => {
  it("los admins sin nivel cuentan como superadmin", () => {
    expect(adminLevelOf({ role: "admin" })).toBe("superadmin");
    expect(adminLevelOf({ role: "admin", adminLevel: "support" })).toBe("support");
    expect(adminLevelOf({ role: "admin", adminLevel: "raro" })).toBe("superadmin");
    expect(adminLevelOf({ role: "user", adminLevel: "superadmin" })).toBeNull();
    expect(adminLevelOf({ role: "support_agent" })).toBeNull();
  });
  it("soporte solo ve; operaciones edita; superadmin borra y gestiona admins", () => {
    expect(can("support", "view")).toBe(true);
    expect(can("support", "write")).toBe(false);
    expect(can("operations", "write")).toBe(true);
    expect(can("operations", "money")).toBe(true);
    expect(can("operations", "delete")).toBe(false);
    expect(can("operations", "bulk")).toBe(false);
    expect(can("operations", "manageAdmins")).toBe(false);
    expect(can("superadmin", "purge")).toBe(true);
    expect(atLeast(null, "support")).toBe(false);
  });
});

describe("rutas y cambios", () => {
  it("valida rutas de documento", () => {
    expect(pathError("projects/A")).toBeNull();
    expect(pathError("projects/A/pos/x")).toBeNull();
    expect(pathError("projects/A/pos")).toMatch(/no es la ruta/);
    expect(pathError("adminAuditLog/x")).toMatch(/no se puede editar/);
    expect(pathError("secrets/x")).toMatch(/no está/);
    expect(pathError("projects/../x")).toMatch(/no válida/);
    expect(pathError("projects//x/y")).toMatch(/no válida/);
  });
  it("valida cambios", () => {
    expect(changeError({ kind: "merge", path: "projects/A", data: { name: "X" } })).toBeNull();
    expect(changeError({ kind: "delete", path: "projects/A/pos/1" })).toBeNull();
    expect(changeError({ kind: "set", path: "projects/A" })).toMatch(/Faltan/);
    expect(changeError({ kind: "merge", path: "projects/A", data: { __x: 1 } })).toMatch(/Campo/);
    expect(changeError({ kind: "boom", path: "projects/A" })).toMatch(/Tipo/);
  });
  it("sabe a qué proyecto pertenece una ruta", () => {
    expect(projectOfPath("projects/A/pos/1")).toBe("A");
    expect(projectOfPath("users/u1")).toBeNull();
  });
});

describe("dinero cerrado", () => {
  it("marca facturas pagadas, POs cerradas y pagos", () => {
    expect(isClosedMoney("projects/A/invoices/1", { status: "paid" })).toBe("factura pagada");
    expect(isClosedMoney("projects/A/invoices/1", { status: "approved", paidAt: { __time: "2026-01-01" } })).toBe("factura pagada");
    expect(isClosedMoney("projects/A/invoices/1", { status: "approved" })).toBeNull();
    expect(isClosedMoney("projects/A/pos/1", { status: "closed" })).toBe("PO cerrada");
    expect(isClosedMoney("projects/A/pos/1", { status: "approved" })).toBeNull();
    expect(isClosedMoney("projects/A/payments/1", { amount: 3 })).toBe("pago");
    expect(isClosedMoney("projects/A/payments/1", null)).toBeNull();
    expect(isClosedMoney("projects/A/invoices/1/files/2", { status: "paid" })).toBeNull();
  });
});

describe("simular un cambio", () => {
  const before = { name: "Viejo", modules: { accounting: true, sign: false }, n: 1 };
  it("merge reemplaza campos de primer nivel y borra con __delete", () => {
    const after = projectChange(before, { kind: "merge", path: "projects/A", data: { name: "Nuevo", n: { __delete: true } } });
    expect(after).toEqual({ name: "Nuevo", modules: { accounting: true, sign: false } });
  });
  it("merge con ruta de puntos cambia solo ese campo del mapa", () => {
    const after = projectChange(before, { kind: "merge", path: "projects/A", data: { "modules.sign": true } });
    expect(after?.modules).toEqual({ accounting: true, sign: true });
    expect(before.modules.sign).toBe(false);
  });
  it("set sustituye el documento; delete lo quita", () => {
    expect(projectChange(before, { kind: "set", path: "projects/A", data: { x: 1 } })).toEqual({ x: 1 });
    expect(projectChange(before, { kind: "delete", path: "projects/A" })).toBeNull();
  });
  it("__now se muestra como una hora", () => {
    const at = new Date("2026-03-01T10:00:00Z");
    expect(projectChange(null, { kind: "set", path: "projects/A", data: { t: { __now: true } } }, at)).toEqual({ t: { __time: at.toISOString() } });
  });
  it("calcula las diferencias campo a campo", () => {
    const d = diffFields(before, { ...before, name: "Otro", extra: 2 });
    expect(d.map((x) => x.field)).toEqual(["extra", "name"]);
    expect(diffFields(before, { ...before })).toEqual([]);
    expect(diffFields(null, { a: 1 })).toEqual([{ field: "a", before: null, after: 1 }]);
  });
  it("deepEqual ignora el orden de las claves y los undefined", () => {
    expect(deepEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1, x: undefined }, { a: 1 })).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
  });
  it("el inverso de crear es borrar y el de cambiar es restaurar", () => {
    expect(inverseChange("projects/A/pos/1", null)).toEqual({ kind: "delete", path: "projects/A/pos/1" });
    expect(inverseChange("projects/A", before)).toEqual({ kind: "set", path: "projects/A", data: before });
  });
});
