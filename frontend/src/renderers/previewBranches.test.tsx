// Edit-mode discriminated unions: every branch is stacked as its own real section.
import "@/schema-form/test-utils";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import address from "../../../fixtures/address.acme.json";
import { JsonFormsRenderer } from "./jsonforms";
import { RjsfRenderer } from "./rjsf";
import { TanstackFormRenderer } from "./tanstack";
import type { UiSchema } from "./tanstack/uischema";

type Json = Record<string, unknown>;

function findControl(ui: unknown, scope: string): Json | undefined {
	const node = ui as Json;
	if (node?.type === "Control" && node.scope === scope) return node;
	const elements = (node?.elements ?? []) as Json[];
	for (const el of elements) {
		const found = findControl(el, scope);
		if (found) return found;
	}
	const detail = (node?.options as Json | undefined)?.detail;
	return detail ? findControl(detail, scope) : undefined;
}

/** The show_hidden=true shape: the union Control asks for previewBranches. */
function previewSpec(withRjsf = false) {
	const schema = structuredClone(address.schema) as Json;
	const uischema = structuredClone(address.uischema) as UiSchema;
	const control = findControl(uischema, "#/properties/address");
	control!.options = { ...((control!.options ?? {}) as Json), previewBranches: true };
	const rjsf = withRjsf ? (structuredClone(address.rjsf) as Json) : undefined;
	if (rjsf) {
		const ui = (rjsf.uiSchema as Json).address as Json;
		ui["ui:field"] = "branches";
	}
	return { schema, uischema, rjsf };
}

const SECTIONS = '[data-slot="field-section"]';
const TITLES = ["France", "Germany", "United States", "Japan"];

function assertStacked(container: HTMLElement, preview: string) {
	const sections = Array.from(container.querySelectorAll<HTMLElement>(SECTIONS));
	expect(sections).toHaveLength(4);
	expect(sections.map((s) => s.querySelector("legend")?.textContent)).toEqual(TITLES);

	const [fr, de, us, jp] = sections;
	expect(within(fr).getByText(/Postal code/)).toBeTruthy();
	expect(within(de).getByText(/Postleitzahl/)).toBeTruthy();
	expect(within(us).getByText(/^State/)).toBeTruthy();
	expect(within(jp).getByText(/^Prefecture/)).toBeTruthy();
	expect(within(fr).queryByText(/^State/)).toBeNull();
	expect(within(de).queryByText(/^State/)).toBeNull();
	expect(within(us).queryByText(/^Prefecture/)).toBeNull();
	expect(within(jp).queryByText(/^State/)).toBeNull();

	const box = container.querySelector(`[data-testid^="${preview}"]`)!;
	expect(box.querySelectorAll(":scope > [data-slot=separator]")).toHaveLength(3);
	expect(screen.queryByLabelText(/^Country/)).toBeNull();
	expect(screen.queryByRole("tablist")).toBeNull();
}

afterEach(cleanup);

describe("preview branches", () => {
	it("TanStack stacks one real section per oneOf branch", async () => {
		const { schema, uischema } = previewSpec();
		const { container } = render(
			<TanstackFormRenderer
				schema={schema as never}
				uischema={uischema}
				value={{ address: { country: "FR", street: "1 rue X", postal_code: "75001", city: "Paris" } }}
				onChange={() => {}}
			/>,
		);
		await waitFor(() => expect(container.querySelectorAll(SECTIONS)).toHaveLength(4));
		assertStacked(container, "union-preview");
	});

	it("JSON Forms stacks one dispatched section per oneOf branch", async () => {
		const { schema, uischema } = previewSpec();
		const { container } = render(
			<JsonFormsRenderer
				schema={schema as never}
				uischema={uischema as never}
				value={{ address: { country: "FR", street: "1 rue X", postal_code: "75001", city: "Paris" } }}
				onChange={() => {}}
			/>,
		);
		await waitFor(() => expect(container.querySelectorAll(SECTIONS)).toHaveLength(4));
		assertStacked(container, "jf-union-preview-");
		expect(screen.queryByText(/Unsupported/i)).toBeNull();
	});

	it("RJSF stacks one SchemaField section per oneOf branch, without a nested form", async () => {
		const { schema, uischema, rjsf } = previewSpec(true);
		const { container } = render(
			<RjsfRenderer
				schema={schema as never}
				uischema={uischema as never}
				rjsf={rjsf as never}
				value={{ address: { country: "FR", street: "1 rue X", postal_code: "75001", city: "Paris" } }}
				onChange={() => {}}
			/>,
		);
		await waitFor(() => expect(container.querySelectorAll(SECTIONS)).toHaveLength(4));
		assertStacked(container, "rjsf-branches-");
		expect(screen.queryByText(/Unsupported field/i)).toBeNull();
		expect(container.querySelectorAll("form")).toHaveLength(1);
	});
});
