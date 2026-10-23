// Written for this playground.
import { describe, expect, test } from "vitest";
import type { SchemaObject } from "../types/json-schema";
import { resolveConditionals } from "./resolveConditionals";

const schema: SchemaObject = {
	type: "object",
	properties: {
		has_allergies: { type: "boolean" },
		allergies: { type: "array", items: { type: "string" } },
	},
	required: ["has_allergies"],
	allOf: [
		{
			if: { properties: { has_allergies: { const: true } }, required: ["has_allergies"] },
			then: { required: ["allergies"], properties: { allergies: { minItems: 1 } } },
			else: { properties: { allergies: { description: "n/a" } } },
		},
	],
};

describe("resolveConditionals", () => {
	test("applies then when the condition matches", () => {
		const out = resolveConditionals(schema, { has_allergies: true }, schema);
		expect(out.required).toEqual(["has_allergies", "allergies"]);
		expect(out.properties?.allergies.minItems).toBe(1);
		expect(out.properties?.allergies.type).toBe("array");
		expect(out.allOf).toBeUndefined();
	});

	test("applies else when it does not match", () => {
		const out = resolveConditionals(schema, { has_allergies: false }, schema);
		expect(out.required).toEqual(["has_allergies"]);
		expect(out.properties?.allergies.minItems).toBeUndefined();
		expect(out.properties?.allergies.description).toBe("n/a");
	});

	test("re-resolves when values change", () => {
		const a = resolveConditionals(schema, { has_allergies: true }, schema);
		const b = resolveConditionals(schema, { has_allergies: false }, schema);
		expect(a.required).not.toEqual(b.required);
	});

	test("supports plain if/then at the top and $ref in allOf", () => {
		const root: SchemaObject = {
			$defs: { Base: { type: "object", properties: { kind: { type: "string" } } } },
			allOf: [{ $ref: "#/$defs/Base" }],
			if: { properties: { kind: { const: "x" } }, required: ["kind"] },
			then: { properties: { extra: { type: "string" } } },
		};
		expect(resolveConditionals(root, { kind: "x" }, root).properties).toHaveProperty("extra");
		expect(resolveConditionals(root, { kind: "y" }, root).properties).not.toHaveProperty("extra");
	});

	test("returns same identity when nothing is conditional", () => {
		const plain: SchemaObject = { type: "object", properties: {} };
		expect(resolveConditionals(plain, {}, plain)).toBe(plain);
	});
});
