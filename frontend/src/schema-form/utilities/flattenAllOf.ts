// Written for this playground (if/then/else + allOf handling).
import merge from "lodash.merge";
import type { SchemaObject } from "../types/json-schema";
import { isArray, isReferenceObject } from "./guards";
import { getSchemaDefinition } from "./mergeSchemaPropertyDefinition";

export const CONDITIONALS_KEY = "x-conditionals";

function hasIf(s: SchemaObject): boolean {
	return s.if !== undefined;
}

/**
 * Merge `allOf` members into one schema. Members carrying `if` are not merged
 * (merging would apply `then` unconditionally); they are collected under
 * `x-conditionals` so they can be resolved against live values.
 */
export function flattenAllOf(
	property: SchemaObject,
	root: SchemaObject,
	depth = 0,
): SchemaObject {
	if (!isArray(property.allOf) || depth > 8) {
		return property;
	}
	const { allOf, ...base } = property;
	const conditionals: SchemaObject[] = isArray(base[CONDITIONALS_KEY])
		? [...(base[CONDITIONALS_KEY] as SchemaObject[])]
		: [];

	let acc: SchemaObject = {};
	for (const member of allOf) {
		let resolved: SchemaObject = member;
		if (isReferenceObject(member)) {
			const { $ref, ...rest } = member;
			resolved = merge({}, getSchemaDefinition(root, $ref), rest);
		}
		resolved = flattenAllOf(resolved, root, depth + 1);
		const { [CONDITIONALS_KEY]: nested, ...withoutCond } = resolved;
		if (isArray(nested)) {
			conditionals.push(...(nested as SchemaObject[]));
		}
		if (hasIf(withoutCond)) {
			const { if: i, then: t, else: e, ...others } = withoutCond;
			conditionals.push({ if: i, then: t, else: e });
			acc = mergeSchemas(acc, others);
		} else {
			acc = mergeSchemas(acc, withoutCond);
		}
	}

	const merged = mergeSchemas(acc, base);
	if (conditionals.length > 0) {
		merged[CONDITIONALS_KEY] = conditionals;
	}
	return merged;
}

/** lodash.merge but `required` lists are unioned instead of index-merged. */
export function mergeSchemas(a: SchemaObject, b: SchemaObject): SchemaObject {
	const required = Array.from(
		new Set([...(a.required ?? []), ...(b.required ?? [])]),
	);
	const result = merge({}, a, b);
	if (required.length > 0) {
		result.required = required;
	}
	return result;
}
