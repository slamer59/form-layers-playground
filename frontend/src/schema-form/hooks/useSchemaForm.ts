// Adapted from PrefectHQ/prefect (Apache-2.0), modified: ajv validation, no debounce hook.
import { useCallback, useRef, useState } from "react";
import type { SchemaObject } from "../types/json-schema";
import type { SchemaFormValues } from "../types/values";
import { toSchemaFormErrors } from "../types/errors";
import { validateSchemaValues } from "../utilities/validate";
import { useSchemaFormErrors } from "./useSchemaFormErrors";
import { useSchemaFormValues } from "./useSchemaValues";

/** Hook wrapper: values, errors and a `validateForm` that runs ajv against a schema. */
export const useSchemaForm = (initialValues?: SchemaFormValues) => {
	const [values, setValues] = useSchemaFormValues(initialValues);
	const [errors, setErrors] = useSchemaFormErrors();
	const [, setHasValidatedOnce] = useState(false);
	const schemaRef = useRef<SchemaObject | null>(null);

	const validateForm = useCallback(
		async ({ schema }: { schema: SchemaObject }) => {
			schemaRef.current = schema;
			const result = await validateSchemaValues(schema, values);
			setErrors(result.valid ? [] : toSchemaFormErrors(result.errors));
			setHasValidatedOnce(true);
			return result;
		},
		[values, setErrors],
	);

	return { setValues, values, errors, validateForm };
};
