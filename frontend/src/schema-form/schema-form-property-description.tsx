// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { useMemo } from "react";
import type { SchemaObject } from "./types/json-schema";

export type SchemaFormPropertyDescriptionProps = {
	property: SchemaObject;
};

export function SchemaFormPropertyDescription({
	property,
}: SchemaFormPropertyDescriptionProps) {
	// Descriptions come from doc strings with short line lengths: drop single line breaks.
	const description = useMemo(() => {
		return property.description?.replace(/\n(?!\n)/g, " ");
	}, [property.description]);

	return (
		description && (
			<p className="text-sm text-muted-foreground">{description}</p>
		)
	);
}
