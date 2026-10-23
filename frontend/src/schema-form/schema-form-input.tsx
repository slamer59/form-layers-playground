// Adapted from PrefectHQ/prefect (Apache-2.0), modified: no Prefect kinds / block documents;
// adds widget overrides, discriminated unions, const, and a recursion guard.
import { useContext, useState } from "react";
import { Button } from "@/components/ui/button";
import { SchemaFormInputAllOf } from "./schema-form-input-all-of";
import { SchemaFormInputAnyOf } from "./schema-form-input-any-of";
import { SchemaFormInputArray } from "./schema-form-input-array";
import { SchemaFormInputBoolean } from "./schema-form-input-boolean";
import { SchemaFormInputConst } from "./schema-form-input-const";
import { SchemaFormInputDiscriminatedUnion } from "./schema-form-input-discriminated-union";
import { SchemaFormInputInteger } from "./schema-form-input-integer";
import { SchemaFormInputNull } from "./schema-form-input-null";
import { SchemaFormInputNumber } from "./schema-form-input-number";
import { SchemaFormInputObject } from "./schema-form-input-object";
import { SchemaFormInputString } from "./schema-form-input-string";
import { SchemaFormInputUnknown } from "./schema-form-input-unknown";
import { getWidget, renderWidget } from "./schema-form-input-widget";
import type { SchemaFormErrors } from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import {
	DepthContext,
	useSchemaFormContext,
} from "./use-schema-form-context";
import { asArray, asObject, asType } from "./utilities/asType";
import { isDiscriminatedUnion } from "./utilities/discriminator";
import {
	isAllOfObject,
	isAnyOfObject,
	isOneOfObject,
	isRecord,
} from "./utilities/guards";

export type SchemaFormInputProps = {
	value: unknown;
	onValueChange: (value: unknown) => void;
	errors: SchemaFormErrors;
	property: SchemaObject;
	id: string;
	nested?: boolean;
};

const DEFAULT_COLLAPSE_DEPTH = 6;
const DEFAULT_MAX_DEPTH = 24;

function isComposite(property: SchemaObject): boolean {
	return (
		property.type === "object" ||
		property.type === "array" ||
		Array.isArray(property.type) ||
		property.anyOf !== undefined ||
		property.oneOf !== undefined ||
		property.allOf !== undefined
	);
}

/**
 * Recursion guard: every input nests one level deeper. A recursive `$ref` tree is only
 * ever materialised as deep as the user (or the value) goes; past `collapseDepth`
 * composite children render collapsed until asked for, past `maxDepth` they never render.
 */
export function SchemaFormInput(props: SchemaFormInputProps) {
	const depth = useContext(DepthContext);
	const { collapseDepth = DEFAULT_COLLAPSE_DEPTH, maxDepth = DEFAULT_MAX_DEPTH } =
		useSchemaFormContext();
	const [expanded, setExpanded] = useState(false);

	if (depth >= maxDepth && isComposite(props.property)) {
		return (
			<p className="text-sm text-muted-foreground" data-testid="max-depth">
				Maximum nesting depth reached.
			</p>
		);
	}

	if (depth >= collapseDepth && !expanded && isComposite(props.property)) {
		return (
			<Button
				type="button"
				variant="outline"
				size="sm"
				data-testid="collapsed-children"
				onClick={() => setExpanded(true)}
			>
				Show nested fields
			</Button>
		);
	}

	return (
		<DepthContext.Provider value={depth + 1}>
			<SchemaFormInputInner {...props} />
		</DepthContext.Provider>
	);
}

function SchemaFormInputInner({
	value,
	onValueChange,
	errors,
	property,
	id,
	nested = true,
}: SchemaFormInputProps) {
	const widget = getWidget(property);
	if (isDiscriminatedUnion(property)) {
		const hints = property["x-ui"];
		return (
			<SchemaFormInputDiscriminatedUnion
				value={value}
				property={property}
				onValueChange={onValueChange}
				errors={errors}
				selector={widget === "select" ? "select" : "tabs"}
				previewBranches={isRecord(hints) && hints.previewBranches === true}
				id={id}
			/>
		);
	}

	if (widget && widget !== "checkboxes" && widget !== "multiselect") {
		const element = renderWidget({ widget, value, onValueChange, property, id });
		if (element) {
			return element;
		}
	}

	if (isAnyOfObject(property)) {
		return (
			<SchemaFormInputAnyOf
				value={value}
				property={property}
				onValueChange={onValueChange}
				errors={errors}
			/>
		);
	}

	// pydantic always uses anyOf even when it means oneOf: treat them the same.
	if (isOneOfObject(property)) {
		const { oneOf, ...rest } = property;
		return (
			<SchemaFormInputAnyOf
				value={value}
				property={{ ...rest, anyOf: oneOf }}
				onValueChange={onValueChange}
				errors={errors}
			/>
		);
	}

	// same as an anyOf, so convert it and reuse the component
	if (Array.isArray(property.type)) {
		const { type, ...rest } = property;
		const propertyWithAnyOf = {
			...rest,
			anyOf: type.map((t) => ({ type: t })),
		};

		return (
			<SchemaFormInputAnyOf
				value={value}
				property={propertyWithAnyOf}
				onValueChange={onValueChange}
				errors={errors}
			/>
		);
	}

	if (isAllOfObject(property)) {
		return (
			<SchemaFormInputAllOf
				value={value}
				onValueChange={onValueChange}
				errors={errors}
				property={property}
				id={id}
			/>
		);
	}

	if ("const" in property && property.const !== undefined) {
		return (
			<SchemaFormInputConst
				value={value}
				onValueChange={onValueChange}
				constValue={property.const}
			/>
		);
	}

	if (property.type === "string") {
		return (
			<SchemaFormInputString
				value={asType(value, String)}
				onValueChange={onValueChange}
				property={property}
				id={id}
			/>
		);
	}

	if (property.type === "integer") {
		return (
			<SchemaFormInputInteger
				value={asType(value, Number)}
				onValueChange={onValueChange}
				property={property}
				id={id}
			/>
		);
	}

	if (property.type === "number") {
		return (
			<SchemaFormInputNumber
				value={asType(value, Number)}
				onValueChange={onValueChange}
				property={property}
				id={id}
			/>
		);
	}

	if (property.type === "boolean") {
		return (
			<SchemaFormInputBoolean
				value={asType(value, Boolean)}
				onValueChange={onValueChange}
				property={property}
				id={id}
			/>
		);
	}

	if (
		property.type === "object" ||
		(property.type === undefined &&
			(property.properties !== undefined || property.additionalProperties !== undefined))
	) {
		return (
			<SchemaFormInputObject
				values={asObject(value)}
				property={property}
				onValuesChange={onValueChange as never}
				errors={errors}
				nested={nested}
			/>
		);
	}

	if (property.type === "array") {
		return (
			<SchemaFormInputArray
				values={asArray(value)}
				property={property}
				onValuesChange={onValueChange}
				errors={errors}
				id={id}
			/>
		);
	}

	if (property.type === "null") {
		return <SchemaFormInputNull value={value} onValueChange={onValueChange} />;
	}

	return (
		<SchemaFormInputUnknown
			value={value}
			onValueChange={onValueChange}
			property={property}
			id={id}
		/>
	);
}
