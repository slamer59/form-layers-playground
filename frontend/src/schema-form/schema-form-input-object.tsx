// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Fragment, useCallback, useEffect, useMemo, useRef } from "react";
import { Separator } from "@/components/ui/separator";
import { FieldSection } from "./field-section";
import { GridCell, GridRow, readLayout, readSpan } from "./layout-grid";
import { SchemaFormInputKeyValue } from "./schema-form-input-key-value";
import { SchemaFormProperty } from "./schema-form-property";
import {
	isSchemaValueIndexError,
	isSchemaValuePropertyError,
	type SchemaFormErrors,
} from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import { useSchemaFormContext } from "./use-schema-form-context";
import { isDiscriminatedUnion } from "./utilities/discriminator";
import { isRecord } from "./utilities/guards";
import {
	getConditionalOutcome,
	resolveConditionals,
} from "./utilities/resolveConditionals";
import { sortByPropertyPosition } from "./utilities/sortByPropertyPosition";

export type SchemaFormInputObjectProps = {
	values: Record<string, unknown> | undefined;
	onValuesChange: (values: Record<string, unknown> | undefined) => void;
	property: SchemaObject;
	errors: SchemaFormErrors;
	nested: boolean;
};

export function SchemaFormInputObject({
	values,
	onValuesChange,
	property: declared,
	errors,
	nested,
}: SchemaFormInputObjectProps) {
	const { schema } = useSchemaFormContext();

	// if/then/else (and allOf) are re-resolved from the live values. The outcome key keeps
	// the resolved schema identity stable while no condition flips.
	const outcome = getConditionalOutcome(declared, values, schema);
	const outcomeKey = outcome.join(",");
	// biome-ignore lint/correctness/useExhaustiveDependencies: outcomeKey stands for the values
	const property = useMemo(
		() => resolveConditionals(declared, values, schema, outcome),
		[declared, schema, outcomeKey],
	);

	// Child inputs can emit in the same turn and parents can echo stale values.
	// Retain patches until acknowledged, but flush before the next browser event.
	const pendingPatches = useRef(new Map<string, unknown>());
	const flushScheduled = useRef(false);
	const currentProps = useRef({ values, onValuesChange });
	currentProps.current = { values, onValuesChange };

	const flushPatches = useCallback(() => {
		flushScheduled.current = false;
		const { values: currentValues, onValuesChange: emitValues } =
			currentProps.current;
		const newValues = { ...currentValues };

		for (const [key, value] of pendingPatches.current) {
			newValues[key] = value;

			if (value === undefined) {
				delete newValues[key];
			}
		}

		emitValues(Object.keys(newValues).length === 0 ? undefined : newValues);
	}, []);

	const scheduleFlush = useCallback(() => {
		if (flushScheduled.current) {
			return;
		}

		flushScheduled.current = true;
		queueMicrotask(flushPatches);
	}, [flushPatches]);

	useEffect(() => {
		for (const [key, value] of pendingPatches.current) {
			const acknowledged =
				value === undefined
					? !Object.hasOwn(values ?? {}, key)
					: Object.is(values?.[key], value);

			if (acknowledged) {
				pendingPatches.current.delete(key);
			}
		}

		if (pendingPatches.current.size > 0) {
			scheduleFlush();
		}
	}, [values, scheduleFlush]);

	const properties = useMemo(() => {
		return Object.entries(property.properties ?? {}).sort(([, a], [, b]) =>
			sortByPropertyPosition(a, b),
		);
	}, [property.properties]);

	const definedKeys = useMemo(() => new Set(properties.map(([key]) => key)), [properties]);

	// dict[str, X]: free-form keys edited as key/value rows
	const additional = property.additionalProperties;
	const isDict =
		isRecord(additional) ||
		additional === true ||
		(properties.length === 0 && additional !== false);

	const extraValues = useMemo(() => {
		const extras: Record<string, unknown> = {};
		for (const [key, value] of Object.entries(values ?? {})) {
			if (!definedKeys.has(key)) {
				extras[key] = value;
			}
		}
		return extras;
	}, [values, definedKeys]);

	function onPropertyValueChange(key: string, value: unknown) {
		pendingPatches.current.set(key, value);

		scheduleFlush();
	}

	function onExtrasChange(next: Record<string, unknown> | undefined) {
		const nextExtras = next ?? {};
		for (const key of Object.keys(extraValues)) {
			if (!Object.hasOwn(nextExtras, key)) {
				pendingPatches.current.set(key, undefined);
			}
		}
		for (const [key, value] of Object.entries(nextExtras)) {
			pendingPatches.current.set(key, value);
		}
		scheduleFlush();
	}

	function getPropertyErrors(key: string): SchemaFormErrors {
		return errors
			.filter(
				(error) =>
					(isSchemaValuePropertyError(error) && error.property === key) ||
					(isSchemaValueIndexError(error) && String(error.index) === key),
			)
			.flatMap((error) => (typeof error === "string" ? [] : error.errors));
	}

	const ownErrors = errors.filter((error) => typeof error === "string");

	const layout = useMemo(() => readLayout(property), [property]);

	const renderProperty = (key: string, subProperty: SchemaObject) => {
		const field = (
			<SchemaFormProperty
				value={values?.[key]}
				onValueChange={(value) => onPropertyValueChange(key, value)}
				property={subProperty}
				errors={getPropertyErrors(key)}
				required={Boolean(property.required?.includes(key))}
			/>
		);
		// a discriminated union (country selector + branch) reads as its own section
		return isDiscriminatedUnion(subProperty) ? (
			<Fragment key={key}>
				<Separator className="my-2" />
				{field}
			</Fragment>
		) : (
			<Fragment key={key}>{field}</Fragment>
		);
	};

	// With a layout, a row is emitted where its first present field sits in the property order;
	// fields no row lists stay full width. Hidden / absent fields just leave their cell out.
	const body = (() => {
		if (!layout) return properties.map(([key, sub]) => renderProperty(key, sub));
		const byKey = new Map(properties);
		const rowOf = new Map<string, number>();
		layout.forEach((row, i) => {
			for (const f of row.fields) if (byKey.has(f) && !rowOf.has(f)) rowOf.set(f, i);
		});
		const done = new Set<number>();
		return properties.flatMap(([key, sub]) => {
			const i = rowOf.get(key);
			if (i === undefined) return [renderProperty(key, sub)];
			if (done.has(i)) return [];
			done.add(i);
			const row = layout[i];
			const keys = row.fields.filter((f) => rowOf.get(f) === i);
			return [
				<GridRow key={`row-${i}`} columns={row.columns}>
					{keys.map((f) => (
						<GridCell key={f} span={Math.min(readSpan(byKey.get(f)), row.columns)}>
							{renderProperty(f, byKey.get(f) as SchemaObject)}
						</GridCell>
					))}
				</GridRow>,
			];
		});
	})();

	const output = (
		<div className="flex flex-col gap-4">
			{body}
			{isDict && (
				<SchemaFormInputKeyValue
					values={extraValues}
					onValuesChange={onExtrasChange}
					valueSchema={isRecord(additional) ? additional : {}}
					reservedKeys={definedKeys}
					errors={errors
						.filter(isSchemaValuePropertyError)
						.filter((e) => !definedKeys.has(e.property))}
				/>
			)}
			{ownErrors.length > 0 && (
				<p role="alert" className="text-destructive text-sm">
					{ownErrors.join(", ")}
				</p>
			)}
		</div>
	);

	if (nested) {
		return <FieldSection title={property.title}>{output}</FieldSection>;
	}

	return output;
}
