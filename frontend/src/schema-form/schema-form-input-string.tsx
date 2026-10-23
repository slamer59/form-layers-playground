// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Input } from "@/components/ui/input";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import { SchemaFormInputStringFormatDate } from "./schema-form-input-string-format-date";
import { SchemaFormInputStringFormatDateTime } from "./schema-form-input-string-format-datetime";
import { SchemaFormInputStringFormatJson } from "./schema-form-input-string-format-json";
import { SchemaFormInputStringFormatPassword } from "./schema-form-input-string-format-password";
import { getPlaceholder } from "./schema-form-input-widget";
import type { SchemaObject } from "./types/json-schema";
import { isWithPrimitiveEnum } from "./types/schemas";

export type SchemaFormInputStringProps = {
	value: string | undefined;
	onValueChange: (value: string | undefined) => void;
	property: SchemaObject;
	id: string;
};

export function SchemaFormInputString({
	value,
	onValueChange,
	property,
	id,
}: SchemaFormInputStringProps) {
	function handleChange(value: string | undefined) {
		onValueChange(value || undefined);
	}

	if (isWithPrimitiveEnum(property)) {
		return (
			<SchemaFormInputEnum
				multiple={false}
				value={value}
				property={property}
				onValueChange={handleChange}
				id={id}
			/>
		);
	}

	if (property.format === "date") {
		return (
			<SchemaFormInputStringFormatDate
				value={value}
				onValueChange={handleChange}
				id={id}
			/>
		);
	}

	if (property.format === "date-time") {
		return (
			<SchemaFormInputStringFormatDateTime
				value={value}
				onValueChange={handleChange}
				id={id}
			/>
		);
	}

	if (property.format === "json-string") {
		return (
			<SchemaFormInputStringFormatJson
				value={value}
				onValueChange={handleChange}
				id={id}
			/>
		);
	}

	if (property.format === "password") {
		return (
			<SchemaFormInputStringFormatPassword
				value={value}
				onValueChange={handleChange}
				id={id}
			/>
		);
	}

	return (
		<Input
			type={property.format === "email" ? "email" : "text"}
			value={value ?? ""}
			placeholder={getPlaceholder(property)}
			onChange={(e) => handleChange(e.target.value)}
			id={id}
		/>
	);
}
