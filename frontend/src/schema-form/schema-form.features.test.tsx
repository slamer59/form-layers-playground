// Written for this playground.
import "./test-utils";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import { SchemaForm } from "./schema-form";
import type { SchemaObject } from "./types/json-schema";

function Harness({
	schema,
	initial = {},
	spy,
	collapseDepth,
}: {
	schema: SchemaObject;
	initial?: Record<string, unknown>;
	spy?: (v: Record<string, unknown>) => void;
	collapseDepth?: number;
}) {
	const [values, setValues] = useState<Record<string, unknown>>(initial);
	return (
		<SchemaForm
			schema={schema}
			values={values}
			errors={[]}
			collapseDepth={collapseDepth}
			onValuesChange={(v) => {
				spy?.(v);
				setValues(v);
			}}
		/>
	);
}

const lastCall = (spy: ReturnType<typeof vi.fn>) =>
	spy.mock.calls[spy.mock.calls.length - 1]?.[0];

describe("(a) discriminated union", () => {
	const schema: SchemaObject = {
		type: "object",
		properties: { pet: { title: "Pet", oneOf: [{ $ref: "#/$defs/Cat" }, { $ref: "#/$defs/Dog" }], discriminator: { propertyName: "kind", mapping: { cat: "#/$defs/Cat", dog: "#/$defs/Dog" } } } },
		$defs: {
			Cat: { title: "Cat", type: "object", properties: { kind: { const: "cat", type: "string", default: "cat" }, lives: { title: "Lives", type: "integer" } } },
			Dog: { title: "Dog", type: "object", properties: { kind: { const: "dog", type: "string", default: "dog" }, good: { title: "Good boy", type: "boolean" } } },
		},
	};

	test("selects the branch from the discriminator value and hides the tag field", () => {
		render(<Harness schema={schema} initial={{ pet: { kind: "cat", lives: 9 } }} />);
		expect(screen.getByRole("tab", { name: "Cat" })).toHaveAttribute("aria-selected", "true");
		expect(screen.getByLabelText(/Lives/)).toHaveValue(9);
		expect(screen.queryByLabelText(/^kind/i)).toBeNull();
	});

	test("switching branch rewrites the discriminator field", async () => {
		const spy = vi.fn();
		const user = userEvent.setup();
		render(<Harness schema={schema} initial={{ pet: { kind: "cat", lives: 9 } }} spy={spy} />);
		await user.click(screen.getByRole("tab", { name: "Dog" }));
		await waitFor(() => expect(lastCall(spy)).toEqual({ pet: { kind: "dog" } }));
		expect(screen.getByRole("switch", { name: /Good boy/ })).toBeInTheDocument();
		expect(screen.queryByLabelText(/Lives/)).toBeNull();
		await user.click(screen.getByRole("tab", { name: "Cat" }));
		await waitFor(() => expect(lastCall(spy)).toEqual({ pet: { kind: "cat", lives: 9 } }));
	});
});

describe("(b) dict / additionalProperties", () => {
	const schema: SchemaObject = {
		type: "object",
		properties: {
			labels: { title: "Labels", type: "object", additionalProperties: { type: "string" } },
		},
	};

	test("adds and removes key/value rows instead of a JSON textarea", async () => {
		const spy = vi.fn();
		const user = userEvent.setup();
		render(<Harness schema={schema} spy={spy} />);
		await user.click(screen.getByRole("button", { name: /Add entry/ }));
		await user.type(screen.getByLabelText("Key"), "env");
		const valueInput = screen.getAllByRole("textbox").find((el) => el.getAttribute("aria-label") !== "Key");
		await user.type(valueInput as HTMLElement, "prod");
		await waitFor(() => expect(lastCall(spy)).toEqual({ labels: { env: "prod" } }));

		await user.click(screen.getByRole("button", { name: /Add entry/ }));
		const keys = screen.getAllByLabelText("Key");
		await user.type(keys[1], "team");
		await user.click(screen.getAllByRole("button", { name: "Remove entry" })[0]);
		await waitFor(() => expect(screen.getAllByLabelText("Key")).toHaveLength(1));
		expect(screen.getByLabelText("Key")).toHaveValue("team");
	});

	test("shows existing entries and typed values (int)", () => {
		const intSchema: SchemaObject = {
			type: "object",
			properties: { limits: { type: "object", additionalProperties: { type: "integer" } } },
		};
		render(<Harness schema={intSchema} initial={{ limits: { cpu: 2, mem: 8 } }} />);
		expect(screen.getAllByLabelText("Key").map((e) => (e as HTMLInputElement).value)).toEqual(["cpu", "mem"]);
		expect(screen.getAllByRole("spinbutton").map((e) => (e as HTMLInputElement).value)).toEqual(["2", "8"]);
	});

	test("flags duplicate keys", async () => {
		const user = userEvent.setup();
		render(<Harness schema={schema} initial={{ labels: { a: "1" } }} />);
		await user.click(screen.getByRole("button", { name: /Add entry/ }));
		await user.type(screen.getAllByLabelText("Key")[1], "a");
		expect(screen.getAllByText("Duplicate key").length).toBeGreaterThan(0);
	});
});

describe("(c) if/then/else", () => {
	const schema: SchemaObject = {
		type: "object",
		properties: {
			has_pet: { type: "boolean", title: "Has pet" },
			note: { type: "string", title: "Note" },
		},
		allOf: [
			{
				if: { properties: { has_pet: { const: true } }, required: ["has_pet"] },
				then: { properties: { pet_name: { type: "string", title: "Pet name" } }, required: ["pet_name"] },
				else: { properties: { reason: { type: "string", title: "Why not" } } },
			},
		],
	};

	test("re-resolves the effective schema from the current values", async () => {
		const user = userEvent.setup();
		render(<Harness schema={schema} initial={{ has_pet: false }} />);
		expect(screen.getByLabelText(/Why not/)).toBeInTheDocument();
		expect(screen.queryByLabelText(/Pet name/)).toBeNull();
		await user.click(screen.getByRole("switch"));
		await waitFor(() => expect(screen.getByLabelText(/Pet name/)).toBeInTheDocument());
		expect(screen.queryByLabelText(/Why not/)).toBeNull();
	});
});

describe("(d) recursion guard", () => {
	const tree: SchemaObject = {
		type: "object",
		$defs: {
			Node: {
				title: "Node",
				type: "object",
				properties: {
					name: { type: "string", title: "Name" },
					children: { type: "array", title: "Children", items: { $ref: "#/$defs/Node" } },
					next: { anyOf: [{ $ref: "#/$defs/Node" }, { type: "null" }], title: "Next" },
				},
			},
		},
		properties: { root: { $ref: "#/$defs/Node" } },
	};

	function deep(n: number): Record<string, unknown> {
		let node: Record<string, unknown> = { name: "leaf" };
		for (let i = 0; i < n; i++) node = { name: `n${i}`, children: [node], next: node };
		return node;
	}

	test("a very deep value renders collapsed instead of hanging", () => {
		const started = Date.now();
		render(<Harness schema={tree} initial={{ root: deep(60) }} />);
		expect(Date.now() - started).toBeLessThan(5000);
		expect(screen.getAllByTestId("collapsed-children").length).toBeGreaterThan(0);
		expect(screen.getAllByLabelText(/^Name/).length).toBeLessThan(40);
	});

	test("collapsed children can be expanded on demand", async () => {
		const user = userEvent.setup();
		render(<Harness schema={tree} initial={{ root: deep(10) }} collapseDepth={3} />);
		const first = screen.getAllByTestId("collapsed-children")[0];
		await act(async () => {
			await user.click(first);
		});
		expect(first.isConnected).toBe(false);
	});

	test("an empty recursive tree (self-referencing Optional) stays finite", () => {
		render(<Harness schema={tree} />);
		expect(screen.getAllByLabelText(/^Name/).length).toBeLessThan(10);
		expect(screen.getAllByTestId("collapsed-children").length).toBeGreaterThan(0);
	});
});

describe("(e) discriminated union as a select + branch layout", () => {
	const schema: SchemaObject = {
		type: "object",
		properties: {
			address: {
				title: "Address",
				"x-widget": "select",
				oneOf: [{ $ref: "#/$defs/Fr" }, { $ref: "#/$defs/Us" }],
				discriminator: { propertyName: "country", mapping: { FR: "#/$defs/Fr", US: "#/$defs/Us" } },
			},
		},
		$defs: {
			Fr: {
				title: "France",
				type: "object",
				"x-ui": { layout: [{ columns: 2, fields: ["postal_code", "city"] }] },
				required: ["city"],
				properties: {
					country: { const: "FR", type: "string", title: "Country" },
					street: { type: "string", title: "Street" },
					postal_code: { type: "string", title: "Postal code" },
					city: { type: "string", title: "City", "x-ui": { span: 1 } },
				},
			},
			Us: {
				title: "United States",
				type: "object",
				properties: {
					country: { const: "US", type: "string", title: "Country" },
					zip: { type: "string", title: "ZIP" },
				},
			},
		},
	};

	test("one country select, no tabs; picking swaps the sub-form and drops the other branch", async () => {
		const spy = vi.fn();
		const user = userEvent.setup();
		render(<Harness schema={schema} spy={spy} />);
		expect(screen.queryByRole("tab")).toBeNull();
		expect(screen.queryByLabelText(/Postal code/)).toBeNull();
		await user.click(screen.getByRole("combobox", { name: "Country" }));
		await user.click(await screen.findByRole("option", { name: "France" }));
		await waitFor(() => expect(lastCall(spy)).toEqual({ address: { country: "FR" } }));
		await user.type(screen.getByLabelText(/Postal code/), "75001");
		await waitFor(() => expect(lastCall(spy)).toEqual({ address: { country: "FR", postal_code: "75001" } }));

		await user.click(screen.getByRole("combobox", { name: "Country" }));
		await user.click(await screen.findByRole("option", { name: "United States" }));
		await waitFor(() => expect(lastCall(spy)).toEqual({ address: { country: "US" } }));
		expect(screen.getByLabelText(/ZIP/)).toBeInTheDocument();
		expect(screen.queryByLabelText(/Postal code/)).toBeNull();
	});

	test("the branch lays postal_code and city out in one row", () => {
		render(<Harness schema={schema} initial={{ address: { country: "FR" } }} />);
		const row = screen.getByTestId("layout-row");
		expect(row).toHaveAttribute("data-columns", "2");
		expect(row).toContainElement(screen.getByLabelText(/Postal code/));
		expect(row).toContainElement(screen.getByLabelText(/City/));
		expect(row).not.toContainElement(screen.getByLabelText(/Street/));
	});

	test("without x-widget=select the union still renders tabs", () => {
		const tabs = structuredClone(schema);
		delete (tabs.properties as Record<string, SchemaObject>).address["x-widget"];
		render(<Harness schema={tabs} initial={{ address: { country: "FR" } }} />);
		expect(screen.getAllByRole("tab")).toHaveLength(2);
	});
});
