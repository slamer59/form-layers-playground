// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
export const primitivePropertyTypes = [
	"string",
	"integer",
	"number",
	"boolean",
] as const;

export type PrimitivePropertyType = (typeof primitivePropertyTypes)[number];

export function isPrimitivePropertyType(
	value: unknown,
): value is PrimitivePropertyType {
	return (primitivePropertyTypes as readonly unknown[]).includes(value);
}

export type PrimitiveProperty = number | string | boolean;
