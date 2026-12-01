// Máquina de estados (pura) del modo selección: nombre → precio → stock.
import type { FieldName, FieldSelector, Selectors } from "@/types";

export const STEPS: readonly FieldName[] = ["name", "price", "stock"];

export const STEP_PROMPTS: Record<FieldName, string> = {
  name: "Paso 1/3: marcá el nombre del artículo",
  price: "Paso 2/3: marcá el precio",
  stock: "Paso 3/3: marcá el control de stock (o omitilo)",
};

export interface PickFlow {
  /** Modo "elegir elemento" de UN campo de un watch existente (sin recorrer los 3 pasos). */
  single?: FieldName;
  stepIndex: number;
  selectors: Selectors;
  /** Elemento marcado, pendiente de confirmar. */
  candidate: FieldSelector | null;
}

export function initialFlow(single?: FieldName): PickFlow {
  return { ...(single ? { single } : {}), stepIndex: 0, selectors: {}, candidate: null };
}

function stepsOf(flow: PickFlow): readonly FieldName[] {
  return flow.single ? [flow.single] : STEPS;
}

export function currentStep(flow: PickFlow): FieldName | null {
  return stepsOf(flow)[flow.stepIndex] ?? null;
}

export function isDone(flow: PickFlow): boolean {
  return flow.stepIndex >= stepsOf(flow).length;
}

export function capture(flow: PickFlow, sel: FieldSelector): PickFlow {
  return isDone(flow) ? flow : { ...flow, candidate: sel };
}

/** Repetir el paso: descarta el candidato. */
export function retry(flow: PickFlow): PickFlow {
  return { ...flow, candidate: null };
}

/** Confirma el candidato y avanza. Sin candidato no hace nada. */
export function confirm(flow: PickFlow): PickFlow {
  const step = currentStep(flow);
  if (!step || !flow.candidate) return flow;
  return { ...flow, stepIndex: flow.stepIndex + 1, selectors: { ...flow.selectors, [step]: flow.candidate }, candidate: null };
}

/** Solo el stock se puede omitir ("esta web no tiene stock"). */
export function canSkip(flow: PickFlow): boolean {
  return !flow.single && currentStep(flow) === "stock";
}

export function skip(flow: PickFlow): PickFlow {
  return canSkip(flow) ? { ...flow, stepIndex: flow.stepIndex + 1, candidate: null } : flow;
}
