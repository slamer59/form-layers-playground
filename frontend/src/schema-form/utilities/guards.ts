// Adapted from PrefectHQ/prefect (Apache-2.0), modified: own JSON Schema types.
import type { ReferenceObject, SchemaObject } from "../types/json-schema";

export function isString(value: unknown): value is string {
	return typeof value === "string";
}

export function isDefined<T>(value: T | undefined): value is T {
	return value !== undefined;
}

export function isRecord(item: unknown): item is Record<PropertyKey, unknown> {
	return (
		item !== null &&
		typeof item === "object" &&
		!Array.isArray(item) &&
		!(item instanceof Date)
	);
}

export function isArray(item: unknown): item is unknown[] {
	return Array.isArray(item);
}

export function isEmptyObject(value: unknown): value is Record<string, never> {
	return (
		typeof value === "object" &&
		!Array.isArray(value) &&
		value !== null &&
		Object.keys(value).length === 0
	);
}

export function isReferenceObject(
	property: SchemaObject | ReferenceObject,
): property is ReferenceObject {
	return "$ref" in property && typeof property.$ref === "string";
}

export function isAnyOfObject(
	property: SchemaObject,
): property is SchemaObject & { anyOf: SchemaObject[] } {
	return isArray(property.anyOf);
}

export function isOneOfObject(
	property: SchemaObject,
): property is SchemaObject & { oneOf: SchemaObject[] } {
	return isArray(property.oneOf);
}

export function isAllOfObject(
	property: SchemaObject,
): property is SchemaObject & { allOf: SchemaObject[] } {
	return isArray(property.allOf);
}

export function isItemsObject(
	property: SchemaObject,
): property is SchemaObject & { items: SchemaObject | SchemaObject[] } {
	return property.items !== undefined && property.items !== null;
}
