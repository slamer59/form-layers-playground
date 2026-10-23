// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { JsonTextEditor } from "./json-text-editor";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import type { SchemaObject } from "./types/json-schema";
import { isWithPrimitiveEnum } from "./types/schemas";
import { asPrimitive } from "./utilities/asType";

export type SchemaFormInputUnknownProps = {
	value: unknown;
	onValueChange: (value: unknown) => void;
	property: SchemaObject;
	id: string;
};

export function SchemaFormInputUnknown({
	value,
	onValueChange,
	property,
	id,
}: SchemaFormInputUnknownProps) {
	if (isWithPrimitiveEnum(property)) {
		return (
			<SchemaFormInputEnum
				multiple={false}
				value={asPrimitive(value)}
				property={property}
				onValueChange={onValueChange}
				id={id}
			/>
		);
	}

	return <JsonTextEditor id={id} value={value} onValueChange={onValueChange} />;
}
