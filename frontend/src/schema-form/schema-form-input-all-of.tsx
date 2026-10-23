// Adapted from PrefectHQ/prefect (Apache-2.0), modified: conditionals (if/then/else) are kept aside for live resolution.
import { useMemo } from "react";
import { SchemaFormInput } from "./schema-form-input";
import type { SchemaFormErrors } from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import { useSchemaFormContext } from "./use-schema-form-context";
import { flattenAllOf } from "./utilities/flattenAllOf";

export type SchemaFormInputAllOfProps = {
	property: SchemaObject & { allOf: SchemaObject[] };
	value: unknown;
	onValueChange: (value: unknown) => void;
	errors: SchemaFormErrors;
	id: string;
};

export function SchemaFormInputAllOf({
	property,
	value,
	onValueChange,
	errors,
	id,
}: SchemaFormInputAllOfProps) {
	const { schema } = useSchemaFormContext();

	const merged = useMemo(() => flattenAllOf(property, schema), [property, schema]);

	return (
		<SchemaFormInput
			value={value}
			onValueChange={onValueChange}
			errors={errors}
			property={merged}
			id={id}
		/>
	);
}
