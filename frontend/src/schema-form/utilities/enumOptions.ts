// Written for this playground: option lists for enum-like schemas.
import type { SchemaObject } from "../types/json-schema";
import type { PrimitiveProperty } from "../types/primitives";
import { isArray } from "./guards";
import { mergeSchemaPropertyDefinition } from "./mergeSchemaPropertyDefinition";

export type EnumOption = { value: PrimitiveProperty; label: string };

function isPrimitive(v: unknown): v is PrimitiveProperty {
	return ["string", "number", "boolean"].includes(typeof v);
}

/** Options for a scalar schema: enum, const-oneOf, boolean. */
export function getScalarOptions(
	property: SchemaObject,
	root: SchemaObject,
): EnumOption[] | undefined {
	if (isArray(property.enum) && property.enum.every(isPrimitive)) {
		return (property.enum as PrimitiveProperty[]).map((value) => ({
			value,
			label: String(value),
		}));
	}
	if (
		isArray(property.oneOf) &&
		property.oneOf.length > 0 &&
		property.oneOf.every((o) => isPrimitive(o.const))
	) {
		return property.oneOf.map((o) => ({
			value: o.const as PrimitiveProperty,
			label: o.title ?? String(o.const),
		}));
	}
	if (property.type === "boolean") {
		return [
			{ value: true, label: "Yes" },
			{ value: false, label: "No" },
		];
	}
	void root;
	return undefined;
}

/** Options for array-of-enum schemas (items.enum, resolving refs). */
export function getArrayItemOptions(
	property: SchemaObject,
	root: SchemaObject,
): EnumOption[] | undefined {
	const items = property.items;
	if (!items || isArray(items)) return undefined;
	return getScalarOptions(mergeSchemaPropertyDefinition(items, root), root);
}
