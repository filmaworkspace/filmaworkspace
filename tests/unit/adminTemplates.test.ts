import { describe, expect, it } from "vitest";
import { compareSetups, flattenConfig, portableApprovals, setupToTemplate, stripMeta, type ProjectSetup } from "@/lib/admin/templates";
import { isFeatureEnabled } from "@/lib/featureFlags";

const setup: ProjectSetup = {
  project: { modules: { accounting: true, team: false, sign: false }, departments: ["Arte", "Sonido"] },
  config: {
    approvals: {
      poApprovals: [{ id: "a", order: 1, approverType: "fixed", approvers: ["u1"], requireAll: false }, { id: "b", order: 2, approverType: "role", roles: ["PM"], requireAll: false }],
      invoiceApprovals: [], updatedAt: { __time: "2026-01-01" }, updatedBy: "u9",
    },
    cost: { poCommitmentTrigger: "on_create", updatedByName: "Ana" },
    company: { taxId: "B1" },
  },
  teamConfig: { departmentOrder: { order: ["Arte"], updatedAt: 1 } },
  budget: [{ a: "01", ad: "A", c: "01.01", d: "x", b: 100 }],
};

describe("plantillas", () => {
  it("quita quién y cuándo", () => {
    expect(stripMeta({ a: 1, updatedAt: 2, createdBy: "x" })).toEqual({ a: 1 });
  });
  it("vacía los aprobadores concretos y avisa", () => {
    const r = portableApprovals(setup.config.approvals);
    expect((r.data.poApprovals as { approvers?: string[] }[])[0].approvers).toEqual([]);
    expect(r.warnings).toHaveLength(1);
    expect(r.data.updatedBy).toBeUndefined();
  });
  it("crea la plantilla solo con las partes elegidas y sin importes si no se piden", () => {
    const { template } = setupToTemplate(setup, { name: " Largo ", description: "", parts: ["departments", "approvals", "budget"], includeAmounts: false });
    expect(template.name).toBe("Largo");
    expect(template.project).toEqual({ departments: ["Arte", "Sonido"] });
    expect(Object.keys(template.config)).toEqual(["approvals"]);
    expect(template.config.company).toBeUndefined();
    expect(template.teamConfig).toEqual({});
    expect(template.budget[0].b).toBe(0);
  });
  it("compara configuraciones campo a campo sin mirar fechas de edición", () => {
    const other: Partial<ProjectSetup> = { ...setup, config: { ...setup.config, cost: { poCommitmentTrigger: "on_approve", updatedByName: "Otro" } } };
    const rows = compareSetups(setup, other);
    expect(rows).toEqual([{ path: "config.cost.poCommitmentTrigger", a: "on_create", b: "on_approve" }]);
    expect(flattenConfig({ a: { b: [1, { c: null }] } })).toEqual({ "a.b[0]": "1", "a.b[1].c": "—" });
  });
});

describe("flags por proyecto y por cuenta", () => {
  const flags = { f: { id: "f", label: "F", description: "", enabledGlobally: false, enabledUserIds: ["u1"], enabledProjectIds: ["P1"], enabledProducerIds: ["C1"] } };
  it("se activa por usuario, proyecto o cuenta", () => {
    expect(isFeatureEnabled(flags, "f", "u1")).toBe(true);
    expect(isFeatureEnabled(flags, "f", "u2")).toBe(false);
    expect(isFeatureEnabled(flags, "f", "u2", { projectId: "P1" })).toBe(true);
    expect(isFeatureEnabled(flags, "f", "u2", { producerIds: [null, "C1"] })).toBe(true);
    expect(isFeatureEnabled(flags, "nope", "u1")).toBe(false);
  });
  it("flags antiguos sin listas nuevas siguen funcionando", () => {
    expect(isFeatureEnabled({ f: { id: "f", label: "", description: "", enabledGlobally: false, enabledUserIds: [] } }, "f", "u", { projectId: "P" })).toBe(false);
  });
});
