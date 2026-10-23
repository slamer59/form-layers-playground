// Adapted from PrefectHQ/prefect (Apache-2.0), modified: own JSON Schema types.
import type { JsonSchema, SchemaObject } from "./json-schema";
import {
	isPrimitivePropertyType,
	type PrimitivePropertyType,
} from "./primitives";

export type WithPosition = {
	position?: number;
};

export type RootSchema = JsonSchema;

export type WithPrimitiveEnum = {
	enum: PrimitivePropertyType[];
};

export function isWithPrimitiveEnum<T extends SchemaObject>(
	property: T,
): property is T & WithPrimitiveEnum {
	return (
		"enum" in property &&
		Array.isArray(property.enum) &&
		property.enum.every((value) => isPrimitivePropertyType(typeof value))
	);
}
