// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Input } from "@/components/ui/input";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import { getPlaceholder } from "./schema-form-input-widget";
import type { SchemaObject } from "./types/json-schema";
import { isWithPrimitiveEnum } from "./types/schemas";

type SchemaFormInputIntegerProps = {
	value: number | undefined;
	onValueChange: (value: number | undefined) => void;
	property: SchemaObject;
	id: string;
};

export function SchemaFormInputInteger({
	value,
	onValueChange,
	property,
	id,
}: SchemaFormInputIntegerProps) {
	if (isWithPrimitiveEnum(property)) {
		return (
			<SchemaFormInputEnum
				multiple={false}
				value={value}
				property={property}
				onValueChange={onValueChange}
				id={id}
			/>
		);
	}

	function handleChange(value: string) {
		if (value === "") {
			onValueChange(undefined);
		} else {
			onValueChange(Number(value));
		}
	}

	return (
		<Input
			type="number"
			min={property.minimum}
			max={property.maximum}
			step="1"
			value={value ?? ""}
			placeholder={getPlaceholder(property)}
			onChange={(e) => handleChange(e.target.value)}
			id={id}
		/>
	);
}
