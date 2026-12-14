// Applies our JSON Forms-style uischema on top of the copied Prefect renderer.
// Written for this playground (not from upstream).
import merge from "lodash.merge";
import type { JsonSchema, SchemaObject } from "@/schema-form/types/json-schema";
import { matchesSchema } from "@/schema-form/utilities/ajv";
import { isArray, isRecord } from "@/schema-form/utilities/guards";
import { mergeSchemaPropertyDefinition } from "@/schema-form/utilities/mergeSchemaPropertyDefinition";

export type UiRule = {
	effect: "SHOW" | "HIDE" | "ENABLE" | "DISABLE";
	condition: { scope?: string; schema: JsonSchema };
};

export type UiOptions = {
	widget?: string;
	help?: string;
	placeholder?: string;
	hidden?: boolean;
	/** Nested Controls for a union field (server `options.detail`). */
	detail?: UiLayout;
	[key: string]: unknown;
};

export type UiControl = {
	type: "Control";
	scope: string;
	label?: string | false;
	options?: UiOptions;
	rule?: UiRule;
};

export type UiLayout = {
	type: string; // VerticalLayout | HorizontalLayout | Group | Categorization | Category ...
	elements?: UiElement[];
	label?: string;
	rule?: UiRule;
	/** HorizontalLayout: `columns` (1-4) and one `spans` entry per element. */
	options?: { columns?: number; spans?: number[]; [key: string]: unknown };
};

export type UiElement = UiControl | UiLayout;
export type UiSchema = UiElement;

export type LayoutInfo = {
	rows: { columns: number; fields: string[] }[];
	spans: Record<string, number>;
};

/**
 * Top-level HorizontalLayout rows -> `{rows, spans}` (field = first path segment of the Control).
 * Server shape: HorizontalLayout { options: { columns, spans[] }, elements: Control[] }.
 * Nested layouts (inside a Group, or whose Controls are not top-level) are ignored.
 */
export function extractLayout(ui: UiSchema | undefined): LayoutInfo | undefined {
	const top = (ui as UiLayout | undefined)?.elements;
	if (!top) return undefined;
	const rows: LayoutInfo["rows"] = [];
	const spans: Record<string, number> = {};
	for (const el of top) {
		if (el.type !== "HorizontalLayout") continue;
		const layout = el as UiLayout;
		const controls = (layout.elements ?? []).filter(
			(c): c is UiControl => c.type === "Control",
		);
		const fields: string[] = [];
		controls.forEach((c, i) => {
			const path = scopeToPath(c.scope);
			if (path.length !== 1) return;
			fields.push(path[0]);
			const span = layout.options?.spans?.[i];
			if (typeof span === "number") spans[path[0]] = span;
		});
		if (fields.length === 0) continue;
		const columns = layout.options?.columns ?? fields.length;
		rows.push({ columns: Math.min(Math.max(columns, 1), 4), fields });
	}
	return rows.length > 0 ? { rows, spans } : undefined;
}

type FlatControl = { control: UiControl; rules: UiRule[] };

export function flattenControls(
	element: UiElement | undefined,
	inherited: UiRule[] = [],
): FlatControl[] {
	if (!element) return [];
	const rules = element.rule ? [...inherited, element.rule] : inherited;
	if (element.type === "Control") {
		const control = element as UiControl;
		// server detail: nested Controls for a field's union branches (absolute scopes, inherited rules)
		const detail = control.options?.detail;
		const nested =
			isRecord(detail) && isArray(detail.elements)
				? flattenControls(detail as UiElement, rules)
				: [];
		return [{ control, rules }, ...nested];
	}
	const elements = (element as UiLayout).elements ?? [];
	return elements.flatMap((child) => flattenControls(child, rules));
}

/** "#/properties/a/properties/b" -> ["a", "b"]. "#" -> []. */
export function scopeToPath(scope: string): string[] {
	const parts = scope.replace(/^#\/?/, "").split("/").filter(Boolean);
	const path: string[] = [];
	for (let i = 0; i < parts.length; i += 2) {
		if (parts[i] === "properties" && parts[i + 1] !== undefined) {
			path.push(decodeURIComponent(parts[i + 1]));
		}
	}
	return path;
}

function valueAt(values: unknown, path: string[]): unknown {
	let cur = values;
	for (const key of path) {
		if (!isRecord(cur)) return undefined;
		cur = cur[key];
	}
	return cur;
}

function isStaticallyHidden(control: UiControl): boolean {
	return (
		control.options?.hidden === true || control.options?.widget === "hidden"
	);
}

/** Paths ("a/b") of controls hidden by options or by a SHOW/HIDE rule against the live values. */
export function evaluateHidden(
	ui: UiSchema | undefined,
	values: unknown,
	root: SchemaObject,
): string[] {
	const hidden: string[] = [];
	for (const { control, rules } of flattenControls(ui)) {
		let isHidden = isStaticallyHidden(control);
		for (const rule of rules) {
			if (isHidden) break;
			if (rule.effect !== "SHOW" && rule.effect !== "HIDE") continue;
			const target = valueAt(values, scopeToPath(rule.condition.scope ?? "#"));
			const matched = matchesSchema(rule.condition.schema, target ?? {}, root);
			isHidden = rule.effect === "SHOW" ? !matched : matched;
		}
		if (isHidden) hidden.push(scopeToPath(control.scope).join("/"));
	}
	return hidden;
}

/** The single non-null member of an Optional[...] union (resolved in place), if that is what `node` is. */
function optionalBranch(
	node: SchemaObject,
	root: SchemaObject,
): SchemaObject | undefined {
	const key = node.anyOf ? "anyOf" : node.oneOf ? "oneOf" : undefined;
	if (!key || node.discriminator) return undefined;
	const union = node[key] as SchemaObject[] | undefined;
	if (!isArray(union)) return undefined;
	const nonNull = union.filter((u) => u.type !== "null");
	if (nonNull.length !== 1 || nonNull.length === union.length) {
		return undefined;
	}
	const index = union.indexOf(nonNull[0]);
	const resolved = mergeSchemaPropertyDefinition(nonNull[0], root);
	union[index] = resolved;
	return resolved;
}

/** Inline a $ref (and drill into Optional / single allOf) so a scope can descend into properties. */
function objectNodeOf(node: SchemaObject, root: SchemaObject): SchemaObject {
	const current = node;
	if (typeof current.$ref === "string") {
		const resolved = mergeSchemaPropertyDefinition(current, root);
		for (const key of Object.keys(current)) delete current[key];
		Object.assign(current, structuredClone(resolved));
	}
	if (!current.properties) {
		const branch = optionalBranch(current, root);
		if (branch) return objectNodeOf(branch, root);
		if (isArray(current.allOf) && current.allOf.length === 1) {
			return objectNodeOf(current.allOf[0], root);
		}
	}
	return current;
}

function unionBranches(node: SchemaObject, root: SchemaObject): SchemaObject[] {
	if (!node.discriminator) return [];
	const key = isArray(node.oneOf) ? "oneOf" : isArray(node.anyOf) ? "anyOf" : undefined;
	if (!key) return [];
	return (node[key] as SchemaObject[]).map((member) => objectNodeOf(member, root));
}

/** Every schema object reachable at `path`; discriminated-union branches are descended into. */
function objectsAt(
	node: SchemaObject,
	path: string[],
	root: SchemaObject,
): SchemaObject[] {
	const current = objectNodeOf(node, root);
	if (path.length === 0) return [current];
	const [key, ...rest] = path;
	if (current.properties?.[key]) {
		return objectsAt(current.properties[key], rest, root);
	}
	return unionBranches(current, root).flatMap((branch) =>
		objectsAt(branch, path, root),
	);
}

/** Objects that can hold the property named by the last path segment. */
function holderObjects(node: SchemaObject, root: SchemaObject): SchemaObject[] {
	const current = objectNodeOf(node, root);
	if (current.properties) return [current];
	return unionBranches(current, root).flatMap((branch) =>
		holderObjects(branch, root),
	);
}

/** Parents of a (possibly nested-union) property path, one per branch. $refs are inlined in place. */
function propertyHolders(
	rootClone: SchemaObject,
	path: string[],
	root: SchemaObject,
): SchemaObject[] {
	if (path.length === 0) return [];
	const key = path[path.length - 1];
	return objectsAt(rootClone, path.slice(0, -1), root)
		.flatMap((parent) => holderObjects(parent, root))
		.filter((parent) => parent.properties?.[key] !== undefined);
}

/**
 * Display schema: labels (title), help (description), placeholder, widget, ordering, and
 * removal of hidden controls. Pure; memoise on (schema, ui, hidden).
 */
export function buildDisplaySchema(
	schema: SchemaObject,
	ui: UiSchema | undefined,
	hiddenPaths: string[] = [],
): SchemaObject {
	if (!ui) return schema;
	const out = structuredClone(schema);
	const orders = new Map<SchemaObject, string[]>();

	for (const { control } of flattenControls(ui)) {
		const path = scopeToPath(control.scope);
		if (path.length === 0) continue;
		const key = path[path.length - 1];
		const holders = propertyHolders(out, path, schema);
		if (holders.length === 0) continue;

		// register the control (and its ancestors, for nested scopes) in the ordering of each parent
		for (let depth = 1; depth <= path.length; depth++) {
			const holderKey = path[depth - 1];
			for (const holder of propertyHolders(out, path.slice(0, depth), schema)) {
				if (holder.properties?.[holderKey] === undefined) continue;
				const order = orders.get(holder) ?? [];
				if (!order.includes(holderKey)) order.push(holderKey);
				orders.set(holder, order);
			}
		}

		const apply = (target: SchemaObject) => {
			if (control.options?.placeholder) {
				target["x-placeholder"] = control.options.placeholder;
			}
			if (control.options?.widget && control.options.widget !== "hidden") {
				target["x-widget"] = control.options.widget;
			}
			if (control.options?.previewBranches === true) {
				target["x-ui"] = {
					...(isRecord(target["x-ui"]) ? target["x-ui"] : {}),
					previewBranches: true,
				};
			}
		};
		for (const parent of holders) {
			const prop = parent.properties?.[key];
			if (!prop) continue;
			if (typeof control.label === "string") prop.title = control.label;
			if (control.options?.help) prop.description = control.options.help;
			apply(prop);
			const inner = optionalBranch(prop, schema);
			if (inner) apply(inner);
		}
	}

	for (const [parent, keys] of orders) {
		const props = parent.properties ?? {};
		const next: Record<string, SchemaObject> = {};
		for (const k of keys) if (props[k]) next[k] = props[k];
		for (const k of Object.keys(props)) if (!(k in next)) next[k] = props[k];
		parent.properties = next;
	}

	// form_layers lists every visible top-level property; one it leaves out is hidden by an overlay
	// (JSON Forms and RJSF drop it the same way). Nested properties are not covered by the uischema.
	const listed = new Set(
		flattenControls(ui)
			.map(({ control }) => scopeToPath(control.scope)[0])
			.filter((k): k is string => typeof k === "string"),
	);
	if (listed.size > 0 && out.properties) {
		for (const k of Object.keys(out.properties)) if (!listed.has(k)) delete out.properties[k];
	}

	for (const hidden of hiddenPaths) {
		const path = hidden.split("/");
		for (const parent of propertyHolders(out, path, schema)) {
			if (parent.properties) delete parent.properties[path[path.length - 1]];
		}
	}

	// row/column layout: carried on the schema as `x-ui.layout` / `x-ui.span` (read by the object input)
	const layout = extractLayout(ui);
	if (layout) {
		out["x-ui"] = { ...(isRecord(out["x-ui"]) ? out["x-ui"] : {}), layout: layout.rows };
		for (const [key, span] of Object.entries(layout.spans)) {
			const prop = out.properties?.[key];
			if (prop) prop["x-ui"] = { ...(isRecord(prop["x-ui"]) ? prop["x-ui"] : {}), span };
		}
	}
	return out;
}

/** Hidden fields keep their schema default: returns values with missing defaults filled in. */
export function withHiddenDefaults(
	schema: SchemaObject,
	hiddenPaths: string[],
	values: Record<string, unknown>,
): Record<string, unknown> {
	let result = values;
	for (const hidden of hiddenPaths) {
		const path = hidden.split("/");
		const leaf = path[path.length - 1];
		const holder = propertyHolders(structuredClone(schema), path, schema).find(
			(parent) => parent.properties?.[leaf]?.default !== undefined,
		);
		const def = holder?.properties?.[leaf]?.default;
		if (def === undefined || valueAt(result, path) !== undefined) continue;
		if (path.length > 1 && !isRecord(valueAt(result, path.slice(0, -1)))) {
			continue;
		}
		result = merge({}, result);
		let cur = result as Record<string, unknown>;
		for (const k of path.slice(0, -1)) cur = cur[k] as Record<string, unknown>;
		cur[path[path.length - 1]] = structuredClone(def);
	}
	return result;
}
