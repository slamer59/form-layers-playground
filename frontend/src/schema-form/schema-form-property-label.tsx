// Adapted from PrefectHQ/prefect (Apache-2.0), modified: required marker instead of "(Optional)".
import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import type { SchemaObject } from "./types/json-schema";
import { useSchemaFormContext } from "./use-schema-form-context";
import { getSchemaObjectLabel } from "./utilities/getSchemaObjectLabel";

export type SchemaFormPropertyLabelProps = {
	property: SchemaObject;
	required: boolean;
	id: string;
};

export function SchemaFormPropertyLabel({
	property,
	required,
	id,
}: SchemaFormPropertyLabelProps) {
	const { schema } = useSchemaFormContext();

	const label = useMemo(
		() => getSchemaObjectLabel(property, schema),
		[property, schema],
	);

	return (
		<Label htmlFor={id}>
			{label}
			{required && (
				<span aria-hidden="true" className="text-destructive">
					*
				</span>
			)}
		</Label>
	);
}
