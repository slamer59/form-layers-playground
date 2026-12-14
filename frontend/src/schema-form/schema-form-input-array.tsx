// Adapted from PrefectHQ/prefect (Apache-2.0), modified: widget overrides for arrays of enums.
import { SchemaFormInputArrayList } from "./schema-form-input-array-list";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import { getWidget, SchemaFormInputArrayWidget } from "./schema-form-input-widget";
import type { SchemaFormErrors } from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import { isWithPrimitiveEnum } from "./types/schemas";
import { useSchemaFormContext } from "./use-schema-form-context";
import { asArray } from "./utilities/asType";
import { getArrayItemOptions } from "./utilities/enumOptions";
import { isItemsObject, isRecord } from "./utilities/guards";
import { mergeSchemaPropertyDefinition } from "./utilities/mergeSchemaPropertyDefinition";

type SchemaFormInputArrayProps = {
	values: unknown[] | undefined;
	onValuesChange: (values: unknown[] | undefined) => void;
	property: SchemaObject;
	errors: SchemaFormErrors;
	id: string;
};

export function SchemaFormInputArray({
	values,
	property,
	onValuesChange,
	errors,
	id,
}: SchemaFormInputArrayProps) {
	const { schema } = useSchemaFormContext();

	const widget = getWidget(property);
	if (
		(widget === "checkboxes" || widget === "multiselect") &&
		getArrayItemOptions(property, schema)
	) {
		return (
			<SchemaFormInputArrayWidget
				widget={widget}
				values={values}
				onValuesChange={onValuesChange}
				property={property}
				id={id}
			/>
		);
	}

	if (isItemsObject(property) && isRecord(property.items)) {
		const items = mergeSchemaPropertyDefinition(
			property.items as SchemaObject,
			schema,
		);

		if (isWithPrimitiveEnum(items)) {
			const merged = { ...property, ...items };

			return (
				<SchemaFormInputEnum
					multiple={true}
					values={asArray(values, "primitive")}
					property={merged}
					onValuesChange={onValuesChange}
					id={id}
				/>
			);
		}
	}

	return (
		<SchemaFormInputArrayList
			property={property}
			values={values}
			onValuesChange={onValuesChange}
			errors={errors}
		/>
	);
}
