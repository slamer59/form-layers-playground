import "@/schema-form/test-utils";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import type { JsonSchema } from "@/schema-form/types/json-schema";
import { TanstackFormRenderer } from "./TanstackFormRenderer";
import type { UiSchema } from "./uischema";

const schema: JsonSchema = {
	title: "Registration",
	type: "object",
	properties: {
		name: { minLength: 1, title: "Name", type: "string" },
		email: { title: "Email", type: "string" },
		age: { maximum: 120, minimum: 18, title: "Age", type: "integer" },
		has_allergies: { default: false, title: "I have allergies", type: "boolean" },
		allergies: { items: { enum: ["gluten", "peanuts"], type: "string" }, title: "Which ones?", type: "array" },
		comment: { default: null, title: "Comment", type: "string" },
		token: { title: "Token", type: "string", default: "t-1" },
	},
	required: ["name", "email", "age"],
	allOf: [
		{
			if: { properties: { has_allergies: { const: true } }, required: ["has_allergies"] },
			then: { required: ["allergies"], properties: { allergies: { minItems: 1 } } },
		},
	],
};

const uischema: UiSchema = {
	type: "VerticalLayout",
	elements: [
		{ type: "Control", scope: "#/properties/email", label: "Work email", options: { widget: "input", placeholder: "you@company.com", help: "Use your company address" } },
		{ type: "Control", scope: "#/properties/name", options: { widget: "input" } },
		{ type: "Control", scope: "#/properties/age", options: { widget: "slider" } },
		{ type: "Control", scope: "#/properties/has_allergies", options: { widget: "checkbox" } },
		{
			type: "Control",
			scope: "#/properties/allergies",
			options: { widget: "multiselect" },
			rule: { effect: "SHOW", condition: { scope: "#", schema: { properties: { has_allergies: { const: true } }, required: ["has_allergies"] } } },
		},
		{ type: "Control", scope: "#/properties/comment", options: { widget: "textarea" } },
		{ type: "Control", scope: "#/properties/token", options: { hidden: true } },
	],
};

function Harness(props: Partial<React.ComponentProps<typeof TanstackFormRenderer>> & { spy?: (v: unknown) => void }) {
	const { spy, ...rest } = props;
	const [value, setValue] = useState<Record<string, unknown>>(rest.value ?? {});
	return (
		<TanstackFormRenderer
			schema={schema}
			uischema={uischema}
			{...rest}
			value={value}
			onChange={(v) => {
				spy?.(v);
				setValue(v);
			}}
		/>
	);
}

const last = (spy: ReturnType<typeof vi.fn>) => spy.mock.calls[spy.mock.calls.length - 1]?.[0];

describe("TanstackFormRenderer", () => {
	test("applies order, label, placeholder, help", () => {
		render(<Harness />);
		const labels = screen.getAllByText(/^(Work email|Name|Age|I have allergies|Comment)/).map((e) => e.textContent);
		expect(labels.slice(0, 3)).toEqual(["Work email*", "Name*", "Age*"]);
		expect(screen.getByPlaceholderText("you@company.com")).toBeInTheDocument();
		expect(screen.getByText("Use your company address")).toBeInTheDocument();
	});

	test("hidden field is not displayed but keeps its default in the value", async () => {
		const spy = vi.fn();
		render(<Harness spy={spy} />);
		expect(screen.queryByText("Token")).toBeNull();
		await waitFor(() => expect(last(spy)).toMatchObject({ token: "t-1" }));
	});

	test("widget overrides: slider, textarea, checkbox", () => {
		render(<Harness />);
		expect(document.querySelector("input[type=range]")).not.toBeNull();
		expect(screen.getByRole("checkbox", { name: /I have allergies/ })).toBeInTheDocument();
		expect(screen.getByLabelText(/Comment/).tagName).toBe("TEXTAREA");
	});

	test("SHOW rule evaluates ajv against live values", async () => {
		const user = userEvent.setup();
		const spy = vi.fn();
		render(<Harness spy={spy} />);
		expect(screen.queryByText(/Which ones/)).toBeNull();
		await user.click(screen.getByRole("checkbox", { name: /I have allergies/ }));
		await waitFor(() => expect(screen.getByText(/Which ones/)).toBeInTheDocument());
		expect(screen.getByRole("button", { name: "gluten" })).toBeInTheDocument();
		await user.click(screen.getByRole("button", { name: "gluten" }));
		await waitFor(() => expect(last(spy)).toMatchObject({ has_allergies: true, allergies: ["gluten"] }));
		await user.click(screen.getByRole("checkbox", { name: /I have allergies/ }));
		await waitFor(() => expect(screen.queryByText(/Which ones/)).toBeNull());
	});

	test("client validation (ajv) shows constraint errors from the live value", async () => {
		render(<Harness value={{ name: "x", email: "a@b.c", age: 5 }} />);
		await waitFor(() => expect(screen.getByText(/must be >= 18/i)).toBeInTheDocument());
	});

	test("external errors are displayed on the matching field", () => {
		render(<Harness errors={[{ path: ["email"], message: "Email already used" }]} />);
		expect(screen.getByText("Email already used")).toBeInTheDocument();
	});

	test("typing emits onChange with the whole value", async () => {
		const user = userEvent.setup();
		const spy = vi.fn();
		render(<Harness spy={spy} />);
		await user.type(screen.getByLabelText(/Name/), "Ada");
		await waitFor(() => expect(last(spy)).toMatchObject({ name: "Ada" }));
	});

	test("onSubmit receives value and validity", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		render(<Harness onSubmit={onSubmit} />);
		await user.click(screen.getByRole("button", { name: "Submit" }));
		await waitFor(() => expect(onSubmit).toHaveBeenCalled());
		expect(onSubmit.mock.calls[0][1]).toEqual({ valid: false });
		expect(screen.getAllByText("Required").length).toBeGreaterThan(0);
	});

	test("works without a uischema", () => {
		render(<Harness uischema={undefined} />);
		expect(screen.getByLabelText(/Name/)).toBeInTheDocument();
		expect(screen.getByText("Token")).toBeInTheDocument();
	});
});

const fixtures = import.meta.glob<{ schema: JsonSchema; uischema: UiSchema }>(
	"../../../../fixtures/*.json",
	{ eager: true, import: "default" },
);

describe("fixtures", () => {
	test("every ../fixtures/*.json spec renders without throwing", () => {
		const specs = Object.entries(fixtures);
		expect(specs.length).toBeGreaterThan(0);
		for (const [, spec] of specs) {
			const { unmount } = render(
				<TanstackFormRenderer schema={spec.schema} uischema={spec.uischema} />,
			);
			expect(document.querySelector("form")).not.toBeNull();
			unmount();
		}
	});
});

describe("HorizontalLayout rows", () => {
	test("renders rows as grids with columns, spans and one cell per field", () => {
		const ui: UiSchema = {
			type: "VerticalLayout",
			elements: [
				{
					type: "HorizontalLayout",
					options: { columns: 3, spans: [2, 1] },
					elements: [
						{ type: "Control", scope: "#/properties/name" },
						{ type: "Control", scope: "#/properties/email" },
					],
				},
				{ type: "HorizontalLayout", options: { columns: 1, spans: [1] }, elements: [{ type: "Control", scope: "#/properties/age" }] },
			],
		};
		render(<TanstackFormRenderer schema={schema} uischema={ui} value={{}} />);
		const rows = screen.getAllByTestId("layout-row");
		expect(rows.map((r) => r.getAttribute("data-columns"))).toEqual(["3", "1"]);
		expect(rows[0].children).toHaveLength(2);
		expect((rows[0].children[0] as HTMLElement).style.getPropertyValue("--span")).toBe("span 2");
		expect(rows[0]).toContainElement(screen.getByLabelText(/Name/));
		expect(rows[0]).toContainElement(screen.getByLabelText(/Email/));
		expect(rows[1]).toContainElement(screen.getByLabelText(/Age/));
		expect(screen.queryByLabelText(/Token/)).toBeNull();
	});
});
