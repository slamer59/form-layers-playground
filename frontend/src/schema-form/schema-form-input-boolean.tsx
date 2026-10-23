// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Switch } from "@/components/ui/switch";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import type { SchemaObject } from "./types/json-schema";
import { isWithPrimitiveEnum } from "./types/schemas";

type SchemaFormInputBooleanProps = {
	value: boolean | undefined;
	onValueChange: (value: boolean | undefined) => void;
	property: SchemaObject;
	id: string;
};

export function SchemaFormInputBoolean({
	value,
	onValueChange,
	property,
	id,
}: SchemaFormInputBooleanProps) {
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

	return (
		<Switch
			checked={value === true}
			onCheckedChange={(checked) => onValueChange(Boolean(checked))}
			id={id}
		/>
	);
}
