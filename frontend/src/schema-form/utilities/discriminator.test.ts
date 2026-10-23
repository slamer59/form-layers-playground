// Written for this playground.
import { describe, expect, test } from "vitest";
import type { SchemaObject } from "../types/json-schema";
import {
	getDiscriminatorBranches,
	isDiscriminatedUnion,
	selectDiscriminatorBranch,
	withoutDiscriminatorField,
} from "./discriminator";

const root: SchemaObject = {
	$defs: {
		Cat: {
			title: "Cat",
			type: "object",
			properties: { kind: { const: "cat", type: "string" }, lives: { type: "integer" } },
		},
		Dog: {
			title: "Dog",
			type: "object",
			properties: { kind: { const: "dog", type: "string" }, good: { type: "boolean" } },
		},
	},
	type: "object",
};
const union: SchemaObject = {
	oneOf: [{ $ref: "#/$defs/Cat" }, { $ref: "#/$defs/Dog" }],
	discriminator: {
		propertyName: "kind",
		mapping: { cat: "#/$defs/Cat", dog: "#/$defs/Dog" },
	},
};

describe("discriminator", () => {
	test("detects a discriminated union", () => {
		expect(isDiscriminatedUnion(union)).toBe(true);
		expect(isDiscriminatedUnion({ anyOf: [{ type: "string" }] })).toBe(false);
	});

	test("reads tags from mapping / const", () => {
		const branches = getDiscriminatorBranches(union, root);
		expect(branches.map((b) => b.tag)).toEqual(["cat", "dog"]);
		expect(branches.map((b) => b.label)).toEqual(["Cat", "Dog"]);
	});

	test("uses mapping when the branch has no const", () => {
		const r: SchemaObject = { $defs: { A: { type: "object", properties: {} } } };
		const u: SchemaObject = {
			oneOf: [{ $ref: "#/$defs/A" }],
			discriminator: { propertyName: "t", mapping: { alpha: "#/$defs/A" } },
		};
		expect(getDiscriminatorBranches(u, r)[0].tag).toBe("alpha");
	});

	test("selects the branch by value", () => {
		const branches = getDiscriminatorBranches(union, root);
		expect(selectDiscriminatorBranch(branches, "kind", { kind: "dog" })?.tag).toBe("dog");
		expect(selectDiscriminatorBranch(branches, "kind", {})).toBeUndefined();
	});

	test("hides the discriminator field for display", () => {
		const [cat] = getDiscriminatorBranches(union, root);
		expect(Object.keys(withoutDiscriminatorField(cat.schema, "kind").properties ?? {})).toEqual(["lives"]);
	});
});
