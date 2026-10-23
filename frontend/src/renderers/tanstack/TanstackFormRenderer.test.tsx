import "@/schema-form/test-utils";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, test, vi } from "vitest";
import type { JsonSchema } from "@/schema-form/types/json-schema";
import { validateValues } from "@/schema-form/utilities/ajv";
import address from "../../../../fixtures/address.acme.json";
import nasty from "../../../../fixtures/nasty.acme.json";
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

const addressSpec = address as unknown as { schema: JsonSchema; uischema: UiSchema };

/** Fixture copy with a help text on the nested CEDEX Control (the committed fixture has none). */
function addressUiWithCedexHelp(): UiSchema {
	const ui = structuredClone(addressSpec.uischema);
	const visit = (element: UiSchema) => {
		if (element.type === "Control") {
			const control = element as { scope?: string; options?: { detail?: UiSchema } };
			if (control.scope === "#/properties/address") {
				const detail = control.options?.detail as { elements?: UiSchema[] } | undefined;
				for (const child of detail?.elements ?? []) {
					if (child.type === "Control") {
						const nested = child as { scope?: string; options?: Record<string, unknown> };
						if (nested.scope?.endsWith("/cedex")) {
							nested.options = { ...(nested.options ?? {}), help: "Business mail routing code" };
						}
					}
				}
			}
			return;
		}
		((element as { elements?: UiSchema[] }).elements ?? []).forEach(visit);
	};
	visit(ui);
	return ui;
}

function AddressHarness() {
	const [value, setValue] = useState<Record<string, unknown>>({});
	return (
		<TanstackFormRenderer
			schema={addressSpec.schema}
			uischema={addressSpec.uischema}
			value={value}
			onChange={setValue}
		/>
	);
}

function SubmittingAddressHarness({
	onSubmit,
}: {
	onSubmit: (value: Record<string, unknown>, info: { valid: boolean }) => void;
}) {
	const [value, setValue] = useState<Record<string, unknown>>({});
	return (
		<TanstackFormRenderer
			schema={addressSpec.schema}
			uischema={addressSpec.uischema}
			value={value}
			onChange={setValue}
			onSubmit={onSubmit}
		/>
	);
}

async function selectCountry(user: UserEvent, name = "Country") {
	await user.click(screen.getByRole("combobox", { name }));
	await user.click(await screen.findByRole("option", { name: "France" }));
}

describe("address nested union detail", () => {
	test("FR has_cedex reveals the labelled nested field and its help, live", async () => {
		const user = userEvent.setup();
		const ui = addressUiWithCedexHelp();
		const { unmount } = render(
			<TanstackFormRenderer
				schema={addressSpec.schema}
				uischema={ui}
				value={{}}
				onChange={() => {}}
			/>,
		);
		expect(screen.queryByText("CEDEX code")).toBeNull();
		await selectCountry(user);
		const hasCedex = await screen.findByRole("switch", { name: /Business address/ });
		await user.click(hasCedex);
		await waitFor(() => expect(screen.getByText("CEDEX code")).toBeInTheDocument());
		expect(screen.getByText("Business mail routing code")).toBeInTheDocument();
		await user.click(hasCedex);
		await waitFor(() => expect(screen.queryByText("CEDEX code")).toBeNull());
		unmount();
	});

	test("US apartment reveals the unit field; JP building reveals the building name", async () => {
		const user = userEvent.setup();
		render(<AddressHarness />);
		await user.click(screen.getByRole("combobox", { name: "Country" }));
		await user.click(await screen.findByRole("option", { name: "United States" }));
		await user.click(await screen.findByRole("switch", { name: /Apartment or suite/ }));
		await waitFor(() => expect(screen.getByText("Apartment or unit")).toBeInTheDocument());
		await user.click(screen.getByRole("combobox", { name: "Country" }));
		await user.click(await screen.findByRole("option", { name: "Japan" }));
		await waitFor(() => expect(screen.queryByText("Apartment or unit")).toBeNull());
		await user.click(await screen.findByRole("switch", { name: /Building or apartment block/ }));
		await waitFor(() => expect(screen.getByText("Building name")).toBeInTheDocument());
	});

	test("ship_to_other reveals the billing address union", async () => {
		const user = userEvent.setup();
		render(<AddressHarness />);
		expect(screen.getAllByRole("combobox", { name: "Country" })).toHaveLength(1);
		await user.click(screen.getByRole("checkbox", { name: /Ship to a different address/ }));
		await waitFor(() => expect(screen.getByText("Billing address")).toBeInTheDocument());
		expect(screen.getAllByRole("combobox", { name: "Country" })).toHaveLength(2);
	});

	test("submitting with has_cedex and an empty cedex fails validation at address.cedex", async () => {
		const onSubmit = vi.fn();
		const user = userEvent.setup();
		render(<SubmittingAddressHarness onSubmit={onSubmit} />);
		await selectCountry(user);
		await user.click(await screen.findByRole("switch", { name: /Business address/ }));
		await waitFor(() => expect(screen.getByText("CEDEX code")).toBeInTheDocument());
		await user.click(screen.getByRole("button", { name: "Submit" }));
		await waitFor(() => expect(onSubmit).toHaveBeenCalled());
		expect(onSubmit.mock.calls[0][1]).toEqual({ valid: false });

		const { valid, errors } = validateValues(addressSpec.schema, {
			name: "Ada",
			address: {
				country: "FR",
				street: "12 rue de Rivoli",
				postal_code: "75001",
				city: "Paris",
				has_cedex: true,
			},
		});
		expect(valid).toBe(false);
		expect(errors.some((e) => e.path.join(".") === "address.cedex")).toBe(true);
	});
});

describe("nested detail hidden controls", () => {
	const unionSchema: JsonSchema = {
		type: "object",
		properties: {
			address: {
				title: "Address",
				discriminator: { propertyName: "country" },
				oneOf: [
					{
						type: "object",
						properties: {
							country: { const: "FR", title: "Country", type: "string" },
							street: { title: "Street", type: "string" },
							secret: { title: "Secret", type: "string", default: "s3" },
						},
					},
				],
			},
		},
	};
	const unionUi: UiSchema = {
		type: "VerticalLayout",
		elements: [
			{
				type: "Control",
				scope: "#/properties/address",
				options: {
					widget: "select",
					detail: {
						type: "VerticalLayout",
						elements: [
							{
								type: "Control",
								scope: "#/properties/address/properties/street",
								label: "Street label",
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

	test("a nested Control with options.hidden does not render", () => {
		render(
			<TanstackFormRenderer
				schema={unionSchema}
				uischema={unionUi}
				value={{ address: { country: "FR" } }}
			/>,
		);
		expect(screen.getByText("Street label")).toBeInTheDocument();
		expect(screen.queryByText("Secret")).toBeNull();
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

describe("nested field sections", () => {
	test("the selected union branch is a section containing the country selector and its fields", async () => {
		const user = userEvent.setup();
		const { container } = render(<AddressHarness />);
		await selectCountry(user);
		const section = container.querySelector(
			'fieldset[data-slot="field-section"]',
		) as HTMLElement | null;
		expect(section).not.toBeNull();
		expect(section?.querySelector("legend")?.textContent).toBe("France");
		expect(within(section as HTMLElement).getByRole("combobox", { name: "Country" })).toBeInTheDocument();
		expect(within(section as HTMLElement).getByLabelText(/Postal code/)).toBeInTheDocument();
		expect(within(section as HTMLElement).getByLabelText(/City/)).toBeInTheDocument();
		await user.click(screen.getByRole("combobox", { name: "Country" }));
		await user.click(await screen.findByRole("option", { name: "United States" }));
		await waitFor(() => expect(section?.querySelector("legend")?.textContent).toBe("United States"));
	});

	test("the root object is not a section", async () => {
		const user = userEvent.setup();
		render(<AddressHarness />);
		await selectCountry(user);
		expect(
			screen.getByLabelText(/^Name/).closest('fieldset[data-slot="field-section"]'),
		).toBeNull();
	});

	test("a plain nested object gets a section titled from its schema", () => {
		const spec = nasty as unknown as { schema: JsonSchema; uischema: UiSchema };
		const { container } = render(
			<TanstackFormRenderer schema={spec.schema} uischema={spec.uischema} value={{}} />,
		);
		const sections = [
			...container.querySelectorAll<HTMLElement>('fieldset[data-slot="field-section"]'),
		];
		const addressSection = sections.find(
			(section) => section.querySelector("legend")?.textContent === "Address",
		);
		expect(addressSection).toBeTruthy();
		expect(within(addressSection as HTMLElement).getByLabelText(/Street/)).toBeInTheDocument();
		expect(
			sections.some((section) => section.querySelector("legend")?.textContent === "Nasty__acme"),
		).toBe(false);
	});
});
