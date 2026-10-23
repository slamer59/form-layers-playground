// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { useEffect } from "react";

export type SchemaFormInputNullProps = {
	value: unknown;
	onValueChange: (value: unknown) => void;
};

export function SchemaFormInputNull({
	value,
	onValueChange,
}: SchemaFormInputNullProps) {
	useEffect(() => {
		if (value !== null) {
			onValueChange(null);
		}
	}, [value, onValueChange]);

	return (
		<p className="text-muted-foreground text-sm">Property is type &quot;None&quot;</p>
	);
}
