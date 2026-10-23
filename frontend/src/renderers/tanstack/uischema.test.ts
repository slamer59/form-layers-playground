import "@/schema-form/test-utils";
import { describe, expect, test } from "vitest";
import type { SchemaObject } from "@/schema-form/types/json-schema";
import {
	buildDisplaySchema,
	extractLayout,
	evaluateHidden,
	scopeToPath,
	type UiSchema,
	withHiddenDefaults,
} from "./uischema";

const schema: SchemaObject = {
	type: "object",
	properties: {
		name: { type: "string", title: "Name" },
		has_allergies: { type: "boolean", default: false },
		allergies: { type: "array", items: { type: "string", enum: ["a", "b"] } },
		secret: { type: "string", default: "s3" },
		address: { $ref: "#/$defs/Address" },
		nick: { anyOf: [{ type: "string" }, { type: "null" }] },
	},
	$defs: {
		Address: {
			type: "object",
			properties: { street: { type: "string" }, zip: { type: "string" } },
		},
	},
};

const ui: UiSchema = {
	type: "VerticalLayout",
	elements: [
		{
			type: "Control",
			scope: "#/properties/has_allergies",
			options: { widget: "checkbox" },
		},
		{
			type: "Control",
			scope: "#/properties/name",
			label: "Full name",
			options: { help: "As on ID", placeholder: "Jane" },
		},
		{
			type: "Control",
			scope: "#/properties/allergies",
			options: { widget: "multiselect" },
			rule: {
				effect: "SHOW",
				condition: {
					scope: "#",
					schema: {
						properties: { has_allergies: { const: true } },
						required: ["has_allergies"],
					},
				},
			},
		},
		{ type: "Control", scope: "#/properties/secret", options: { hidden: true } },
		{
			type: "Control",
			scope: "#/properties/address/properties/zip",
			label: "ZIP",
		},
		{
			type: "Control",
			scope: "#/properties/nick",
			options: { widget: "textarea" },
		},
	],
};

describe("uischema", () => {
	test("scopeToPath", () => {
		expect(scopeToPath("#/properties/a/properties/b")).toEqual(["a", "b"]);
		expect(scopeToPath("#")).toEqual([]);
	});

	test("hidden = options.hidden + failing SHOW rules", () => {
		expect(evaluateHidden(ui, { has_allergies: false }, schema).sort()).toEqual([
			"allergies",
			"secret",
		]);
		expect(evaluateHidden(ui, { has_allergies: true }, schema)).toEqual([
			"secret",
		]);
	});

	test("order, label, help, placeholder, widget, hidden removal", () => {
		const out = buildDisplaySchema(schema, ui, ["secret", "allergies"]);
		expect(Object.keys(out.properties ?? {})).toEqual([
			"has_allergies",
			"name",
			"address",
			"nick",
		]);
		expect(out.properties?.name.title).toBe("Full name");
		expect(out.properties?.name.description).toBe("As on ID");
		expect(out.properties?.name["x-placeholder"]).toBe("Jane");
		expect(out.properties?.has_allergies["x-widget"]).toBe("checkbox");
		// original untouched
		expect(schema.properties?.name.title).toBe("Name");
	});

	test("descends through $ref for nested scopes", () => {
		const out = buildDisplaySchema(schema, ui);
		expect(out.properties?.address.properties?.zip.title).toBe("ZIP");
		expect(Object.keys(out.properties?.address.properties ?? {})).toEqual([
			"zip",
			"street",
		]);
	});

	test("widget on Optional lands on the non-null branch", () => {
		const out = buildDisplaySchema(schema, ui);
		expect(out.properties?.nick.anyOf?.[0]["x-widget"]).toBe("textarea");
	});

	test("hidden fields keep their default", () => {
		expect(withHiddenDefaults(schema, ["secret"], { name: "x" })).toEqual({
			name: "x",
			secret: "s3",
		});
		const same = { name: "x", secret: "kept" };
		expect(withHiddenDefaults(schema, ["secret"], same)).toBe(same);
	});
});

describe("nested detail controls", () => {
	const nestedSchema: SchemaObject = {
		type: "object",
		properties: {
			address: {
				title: "Address",
				discriminator: {
					propertyName: "country",
					mapping: { FR: "#/$defs/Fr", US: "#/$defs/Us" },
				},
				oneOf: [{ $ref: "#/$defs/Fr" }, { $ref: "#/$defs/Us" }],
			},
		},
		$defs: {
			Fr: {
				type: "object",
				properties: {
					country: { const: "FR", type: "string" },
					street: { type: "string", title: "Street" },
					has_cedex: { type: "boolean", default: false },
					cedex: {
						anyOf: [{ type: "string" }, { type: "null" }],
						default: null,
						title: "CEDEX",
					},
					secret: { type: "string", default: "s3" },
				},
			},
			Us: {
				type: "object",
				properties: {
					country: { const: "US", type: "string" },
					street: { type: "string", title: "Street" },
					apartment: { type: "boolean", default: false },
					unit: { anyOf: [{ type: "string" }, { type: "null" }], default: null },
				},
			},
		},
	};

	const shasCedex = {
		properties: { has_cedex: { const: true } },
		required: ["has_cedex"],
	};

	const nestedUi: UiSchema = {
		type: "VerticalLayout",
		elements: [
			{
				type: "Control",
				scope: "#/properties/address",
				label: "Delivery address",
				options: {
					widget: "select",
					detail: {
						type: "VerticalLayout",
						elements: [
							{
								type: "Control",
								scope: "#/properties/address/properties/cedex",
								label: "CEDEX code",
								options: {
									help: "Business mail routing code",
									placeholder: "CEDEX 09",
									widget: "input",
								},
								rule: {
									effect: "SHOW",
									condition: { scope: "#/properties/address", schema: shasCedex },
								},
							},
							{
								type: "Control",
								scope: "#/properties/address/properties/secret",
								options: { hidden: true },
							},
						],
					},
				},
			},
		],
	};

	test("flattening descends into options.detail with inherited rules", () => {
		const flat = evaluateHidden(nestedUi, { address: { has_cedex: false } }, nestedSchema);
		expect(flat.sort()).toEqual(["address/cedex", "address/secret"]);
		expect(evaluateHidden(nestedUi, { address: { has_cedex: true } }, nestedSchema)).toEqual([
			"address/secret",
		]);
	});

	test("nested labels, help, placeholder and widget apply to every union branch", () => {
		const out = buildDisplaySchema(nestedSchema, nestedUi);
		const fr = out.properties?.address.oneOf?.[0];
		expect(fr?.properties?.cedex.title).toBe("CEDEX code");
		expect(fr?.properties?.cedex.description).toBe("Business mail routing code");
		expect(fr?.properties?.cedex["x-placeholder"]).toBe("CEDEX 09");
		expect(fr?.properties?.cedex["x-widget"]).toBe("input");
		const inner = fr?.properties?.cedex.anyOf?.[0];
		expect(inner?.["x-placeholder"]).toBe("CEDEX 09");
		expect(inner?.["x-widget"]).toBe("input");
		// nested ordering: detail Controls come first in their parent
		expect(Object.keys(fr?.properties ?? {})).toEqual([
			"cedex",
			"secret",
			"country",
			"street",
			"has_cedex",
		]);
	});

	test("a hidden nested path is removed from the display schema's union branches", () => {
		const out = buildDisplaySchema(nestedSchema, nestedUi, ["address/cedex"]);
		expect(out.properties?.address.oneOf?.[0].properties).not.toHaveProperty("cedex");
		expect(out.properties?.address.oneOf?.[1].properties).not.toHaveProperty("cedex");
		expect(out.properties?.address.oneOf?.[0].properties).toHaveProperty("street");
	});
});

describe("row layout", () => {
	const rowsUi: UiSchema = {
		type: "VerticalLayout",
		elements: [
			{
				type: "HorizontalLayout",
				options: { columns: 3, spans: [2, 1] },
				elements: [
					{ type: "Control", scope: "#/properties/name" },
					{ type: "Control", scope: "#/properties/has_allergies" },
				],
			},
			{ type: "HorizontalLayout", options: { columns: 1, spans: [1] }, elements: [{ type: "Control", scope: "#/properties/allergies" }] },
		],
	};

	test("extractLayout keeps row grouping, columns and spans", () => {
		expect(extractLayout(rowsUi)).toEqual({
			rows: [
				{ columns: 3, fields: ["name", "has_allergies"] },
				{ columns: 1, fields: ["allergies"] },
			],
			spans: { name: 2, has_allergies: 1, allergies: 1 },
		});
		expect(extractLayout({ type: "VerticalLayout", elements: [] })).toBeUndefined();
	});

	test("buildDisplaySchema carries layout and spans on the schema", () => {
		const out = buildDisplaySchema(schema, rowsUi);
		expect(out["x-ui"]).toEqual({ layout: [
			{ columns: 3, fields: ["name", "has_allergies"] },
			{ columns: 1, fields: ["allergies"] },
		] });
		expect(out.properties?.name["x-ui"]).toEqual({ span: 2 });
		expect(Object.keys(out.properties ?? {})).toEqual(["name", "has_allergies", "allergies"]);
	});
});
