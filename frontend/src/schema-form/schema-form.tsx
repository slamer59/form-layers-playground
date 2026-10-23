// Adapted from PrefectHQ/prefect (Apache-2.0), modified: no kinds, depth options.
import { useCallback } from "react";
import {
	SchemaFormInputObject,
	type SchemaFormInputObjectProps,
} from "./schema-form-input-object";
import { SchemaFormProvider } from "./schema-form-provider";
import type { SchemaFormErrors } from "./types/errors";
import type { SchemaFormValues } from "./types/values";
import type { SchemaFormContext } from "./use-schema-form-context";

export type SchemaFormProps = SchemaFormContext & {
	errors: SchemaFormErrors;
	values: SchemaFormValues;
	onValuesChange: (values: SchemaFormValues) => void;
};

export const SchemaForm = ({
	schema,
	skipDefaultValueInitialization,
	collapseDepth,
	maxDepth,
	values,
	onValuesChange,
	errors,
}: SchemaFormProps) => {
	const context: SchemaFormContext = {
		schema,
		skipDefaultValueInitialization,
		collapseDepth,
		maxDepth,
	};

	const handleValuesChange = useCallback(
		(values: Record<string, unknown> | undefined) => {
			onValuesChange(values ?? {});
		},
		[onValuesChange],
	);

	const properties: Omit<SchemaFormInputObjectProps, "nested"> = {
		values,
		property: schema,
		onValuesChange: handleValuesChange,
		errors,
	};

	return (
		<div className="flex flex-col gap-4">
			<SchemaFormProvider {...context}>
				<SchemaFormInputObject {...properties} nested={false} />
			</SchemaFormProvider>
		</div>
	);
};
