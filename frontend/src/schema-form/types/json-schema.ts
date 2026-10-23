// Adapted from PrefectHQ/prefect (Apache-2.0), modified: hand-written JSON Schema types (no OpenAPI).

export type JsonSchemaType =
	| "string"
	| "number"
	| "integer"
	| "boolean"
	| "object"
	| "array"
	| "null";

export type Discriminator = {
	propertyName: string;
	mapping?: Record<string, string>;
};

/**
 * Permissive JSON Schema (2020-12 / draft-07 flavoured) node.
 * Unknown keywords (x-*) are allowed through the index signature.
 */
export interface JsonSchema {
	$ref?: string;
	$defs?: Record<string, JsonSchema>;
	definitions?: Record<string, JsonSchema>;
	type?: JsonSchemaType | JsonSchemaType[];
	title?: string;
	description?: string;
	default?: unknown;
	const?: unknown;
	enum?: unknown[];
	format?: string;
	// string
	minLength?: number;
	maxLength?: number;
	pattern?: string;
	// numbers
	minimum?: number;
	maximum?: number;
	exclusiveMinimum?: number;
	exclusiveMaximum?: number;
	multipleOf?: number;
	// objects
	properties?: Record<string, JsonSchema>;
	required?: string[];
	additionalProperties?: boolean | JsonSchema;
	patternProperties?: Record<string, JsonSchema>;
	// arrays
	items?: JsonSchema | JsonSchema[];
	prefixItems?: JsonSchema[];
	minItems?: number;
	maxItems?: number;
	uniqueItems?: boolean;
	// composition
	anyOf?: JsonSchema[];
	oneOf?: JsonSchema[];
	allOf?: JsonSchema[];
	not?: JsonSchema;
	if?: JsonSchema;
	then?: JsonSchema;
	else?: JsonSchema;
	discriminator?: Discriminator;
	position?: number;
	[extension: string]: unknown;
}

export type SchemaObject = JsonSchema;
export type ReferenceObject = JsonSchema & { $ref: string };
export type JsonObjectSchema = JsonSchema;
