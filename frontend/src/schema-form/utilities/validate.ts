// Adapted from PrefectHQ/prefect (Apache-2.0), modified: client-side ajv validation instead of a server call.
import type { FieldError } from "../types/errors";
import type { SchemaObject } from "../types/json-schema";
import { validateValues } from "./ajv";

export async function validateSchemaValues(
	schema: SchemaObject,
	values: Record<string, unknown>,
): Promise<{ valid: boolean; errors: FieldError[] }> {
	const { valid, errors } = validateValues(schema, values);
	return {
		valid,
		errors: errors.map(({ path, message }) => ({ path, message })),
	};
}
