// Written for this playground: a schema with `const` has exactly one valid value.
import { useEffect } from "react";
import isEqual from "lodash.isequal";

export function SchemaFormInputConst({
	value,
	onValueChange,
	constValue,
}: {
	value: unknown;
	onValueChange: (value: unknown) => void;
	constValue: unknown;
}) {
	useEffect(() => {
		if (!isEqual(value, constValue)) {
			onValueChange(constValue);
		}
	}, [value, constValue, onValueChange]);

	return (
		<p className="text-sm text-muted-foreground">
			Fixed value: <code>{JSON.stringify(constValue)}</code>
		</p>
	);
}
