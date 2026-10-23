// Written for this playground: re-resolve the effective schema from live values (if/then/else).
import type { SchemaObject } from "../types/json-schema";
import { matchesSchema } from "./ajv";
import { CONDITIONALS_KEY, flattenAllOf, mergeSchemas } from "./flattenAllOf";
import { isArray, isReferenceObject } from "./guards";
import { getSchemaDefinition } from "./mergeSchemaPropertyDefinition";

type Conditional = { if: SchemaObject; then?: SchemaObject; else?: SchemaObject };

function collectConditionals(flat: SchemaObject): Conditional[] {
	const list: Conditional[] = isArray(flat[CONDITIONALS_KEY])
		? (flat[CONDITIONALS_KEY] as Conditional[])
		: [];
	if (flat.if !== undefined) {
		return [{ if: flat.if, then: flat.then, else: flat.else }, ...list];
	}
	return list;
}

export function hasConditionals(property: SchemaObject): boolean {
	return (
		property.if !== undefined ||
		isArray(property.allOf) ||
		isArray(property[CONDITIONALS_KEY])
	);
}

/**
 * For each conditional, whether its `if` matches `value`. Cheap, stable key to
 * memoise the (more expensive, identity-changing) schema resolution on.
 */
export function getConditionalOutcome(
	property: SchemaObject,
	value: unknown,
	root: SchemaObject,
): boolean[] {
	if (!hasConditionals(property)) {
		return [];
	}
	const flat = flattenAllOf(property, root);
	return collectConditionals(flat).map((c) =>
		matchesSchema(c.if, value ?? {}, root),
	);
}

function resolveBranch(branch: SchemaObject, root: SchemaObject): SchemaObject {
	if (isReferenceObject(branch)) {
		const { $ref, ...rest } = branch;
		return mergeSchemas(getSchemaDefinition(root, $ref), rest);
	}
	return branch;
}

/**
 * Effective schema for `value`: `allOf` flattened, then `then`/`else` of every
 * conditional merged in (properties merged, `required` unioned).
 * Returns the input unchanged (same identity) when there are no conditionals.
 */
export function resolveConditionals(
	property: SchemaObject,
	value: unknown,
	root: SchemaObject,
	outcome?: boolean[],
	depth = 0,
): SchemaObject {
	if (!hasConditionals(property) || depth > 4) {
		return property;
	}
	const flat = flattenAllOf(property, root);
	const conditionals = collectConditionals(flat);
	if (conditionals.length === 0) {
		return flat === property ? property : flat;
	}

	const {
		if: _if,
		then: _then,
		else: _else,
		[CONDITIONALS_KEY]: _c,
		...base
	} = flat;
	void _if;
	void _then;
	void _else;
	void _c;

	let effective: SchemaObject = base;
	conditionals.forEach((c, i) => {
		const matched = outcome?.[i] ?? matchesSchema(c.if, value ?? {}, root);
		const branch = matched ? c.then : c.else;
		if (branch) {
			const resolved = resolveBranch(branch, root);
			// branches may nest further conditionals
			const inner = resolveConditionals(resolved, value, root, undefined, depth + 1);
			effective = mergeSchemas(effective, inner);
		}
	});
	return effective;
}
