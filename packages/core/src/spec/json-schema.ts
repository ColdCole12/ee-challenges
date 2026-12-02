import { z } from "zod";
import { SpecSchema } from "./schema";

/**
 * JSON Schema for spec.yaml, generated from the Zod schema. It uses the input
 * shape, so fields with defaults are optional. Cross-field rules (metric
 * references, harness checks) are enforced by validateProblemDir, not here.
 */
export function specJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(SpecSchema, { target: "draft-2020-12", io: "input", unrepresentable: "any" });
  return { ...schema, title: "Challenge spec (spec.yaml)" };
}
