// Written for this playground: uischema `widget` overrides, carried on the schema as `x-widget`.
import type { ReactElement } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SchemaFormInputEnum } from "./schema-form-input-enum";
import { SchemaFormInputStringFormatPassword } from "./schema-form-input-string-format-password";
import type { SchemaObject } from "./types/json-schema";
import type { PrimitiveProperty } from "./types/primitives";
import { useSchemaFormContext } from "./use-schema-form-context";
import {
	getArrayItemOptions,
	getScalarOptions,
	type EnumOption,
} from "./utilities/enumOptions";
import { isArray } from "./utilities/guards";

export const WIDGET_KEY = "x-widget";
export const PLACEHOLDER_KEY = "x-placeholder";

export const widgetNames = [
	"input",
	"textarea",
	"password",
	"slider",
	"checkbox",
	"switch",
	"radio",
	"select",
	"combobox",
	"checkboxes",
	"multiselect",
	"date",
] as const;
export type WidgetName = (typeof widgetNames)[number];

export function getWidget(property: SchemaObject): WidgetName | undefined {
	const direct = property[WIDGET_KEY];
	const ext = property["x-ui"];
	const fromExt =
		ext && typeof ext === "object" ? (ext as { widget?: unknown }).widget : undefined;
	const name = typeof direct === "string" ? direct : fromExt;
	return (widgetNames as readonly unknown[]).includes(name)
		? (name as WidgetName)
		: undefined;
}

export function getPlaceholder(property: SchemaObject): string | undefined {
	const p = property[PLACEHOLDER_KEY];
	return typeof p === "string" ? p : undefined;
}

type WidgetProps = {
	widget: WidgetName;
	value: unknown;
	onValueChange: (value: unknown) => void;
	property: SchemaObject;
	id: string;
};

function isScalarType(property: SchemaObject) {
	return ["string", "number", "integer", "boolean"].includes(String(property.type));
}

function Radios({
	options,
	value,
	onValueChange,
	id,
}: {
	options: EnumOption[];
	value: unknown;
	onValueChange: (v: unknown) => void;
	id: string;
}) {
	const index = options.findIndex((o) => o.value === value);
	return (
		<RadioGroup
			id={id}
			value={index >= 0 ? String(index) : ""}
			onValueChange={(v) => onValueChange(options[Number(v)]?.value)}
		>
			{options.map((o, i) => (
				<div key={String(o.value)} className="flex items-center gap-2">
					<RadioGroupItem value={String(i)} id={`${id}-${i}`} />
					<Label htmlFor={`${id}-${i}`}>{o.label}</Label>
				</div>
			))}
		</RadioGroup>
	);
}

function Checkboxes({
	options,
	values,
	onValuesChange,
	id,
}: {
	options: EnumOption[];
	values: PrimitiveProperty[];
	onValuesChange: (v: PrimitiveProperty[]) => void;
	id: string;
}) {
	return (
		<div className="flex flex-col gap-2" id={id} role="group">
			{options.map((o, i) => {
				const checked = values.includes(o.value);
				return (
					<div key={String(o.value)} className="flex items-center gap-2">
						<Checkbox
							id={`${id}-${i}`}
							checked={checked}
							onCheckedChange={(c) =>
								onValuesChange(
									c ? [...values, o.value] : values.filter((v) => v !== o.value),
								)
							}
						/>
						<Label htmlFor={`${id}-${i}`}>{o.label}</Label>
					</div>
				);
			})}
		</div>
	);
}

function SliderWidget({
	value,
	onValueChange,
	property,
	id,
}: Omit<WidgetProps, "widget">) {
	const min = property.minimum ?? property.exclusiveMinimum ?? 0;
	const max = property.maximum ?? property.exclusiveMaximum ?? 100;
	const step = property.multipleOf ?? (property.type === "integer" ? 1 : 0.01);
	const current = typeof value === "number" ? value : min;
	return (
		<div className="flex items-center gap-3">
			<Slider
				id={id}
				min={min}
				max={max}
				step={step}
				value={[current]}
				onValueChange={(v) => {
					const n = Array.isArray(v) ? v[0] : v;
					onValueChange(n);
				}}
				aria-label={property.title}
			/>
			<span className="w-10 text-right text-sm tabular-nums" data-testid="slider-value">
				{typeof value === "number" ? value : "-"}
			</span>
		</div>
	);
}

/** Returns the overridden input, or null when the widget does not fit the schema (caller falls back). */
export function renderWidget({
	widget,
	value,
	onValueChange,
	property,
	id,
}: WidgetProps): ReactElement | null {
	const placeholder = getPlaceholder(property);
	const numeric = property.type === "number" || property.type === "integer";

	switch (widget) {
		case "input":
			if (property.type === "string" && !property.enum) {
				return (
					<Input
						id={id}
						value={typeof value === "string" ? value : ""}
						placeholder={placeholder}
						onChange={(e) => onValueChange(e.target.value || undefined)}
					/>
				);
			}
			return null;
		case "textarea":
			if (property.type === "string") {
				return (
					<Textarea
						id={id}
						rows={4}
						value={typeof value === "string" ? value : ""}
						placeholder={placeholder}
						onChange={(e) => onValueChange(e.target.value || undefined)}
					/>
				);
			}
			return null;
		case "password":
			if (property.type === "string") {
				return (
					<SchemaFormInputStringFormatPassword
						id={id}
						value={typeof value === "string" ? value : undefined}
						onValueChange={onValueChange}
					/>
				);
			}
			return null;
		case "date":
			if (property.type === "string") {
				return (
					<Input
						id={id}
						type="date"
						value={typeof value === "string" ? value : ""}
						onChange={(e) => onValueChange(e.target.value || undefined)}
					/>
				);
			}
			return null;
		case "slider":
			if (numeric) {
				return (
					<SliderWidget
						value={value}
						onValueChange={onValueChange}
						property={property}
						id={id}
					/>
				);
			}
			return null;
		case "checkbox":
			if (property.type === "boolean") {
				return (
					<Checkbox
						id={id}
						checked={value === true}
						onCheckedChange={(c) => onValueChange(Boolean(c))}
					/>
				);
			}
			return null;
		case "switch":
			if (property.type === "boolean") {
				return (
					<Switch
						id={id}
						checked={value === true}
						onCheckedChange={(c) => onValueChange(Boolean(c))}
					/>
				);
			}
			return null;
		case "radio": {
			const options = isScalarType(property) ? getOptionsForScalar(property) : undefined;
			return options ? (
				<Radios options={options} value={value} onValueChange={onValueChange} id={id} />
			) : null;
		}
		case "select":
		case "combobox": {
			const options = isScalarType(property) ? getOptionsForScalar(property) : undefined;
			if (options && property.type !== "boolean") {
				return (
					<SchemaFormInputEnum
						multiple={false}
						value={value as PrimitiveProperty | undefined}
						property={{ ...property, enum: options.map((o) => o.value) as never }}
						onValueChange={onValueChange}
						id={id}
					/>
				);
			}
			return null;
		}
		case "checkboxes":
		case "multiselect":
			return null; // needs the root schema, see renderArrayWidget
	}
}

function getOptionsForScalar(property: SchemaObject): EnumOption[] | undefined {
	return getScalarOptions(property, {});
}

/** Multi-value widgets for array-of-enum properties. */
export function SchemaFormInputArrayWidget({
	widget,
	values,
	onValuesChange,
	property,
	id,
}: {
	widget: "checkboxes" | "multiselect";
	values: unknown[] | undefined;
	onValuesChange: (v: unknown[] | undefined) => void;
	property: SchemaObject;
	id: string;
}) {
	const { schema } = useSchemaFormContext();
	const options = getArrayItemOptions(property, schema);
	if (!options) return null;
	const current = (isArray(values) ? values : []) as PrimitiveProperty[];

	if (widget === "checkboxes") {
		return (
			<Checkboxes
				options={options}
				values={current}
				onValuesChange={onValuesChange}
				id={id}
			/>
		);
	}
	return (
		<SchemaFormInputEnum
			multiple={true}
			values={current}
			property={{ ...property, enum: options.map((o) => o.value) as never }}
			onValuesChange={onValuesChange as never}
			id={id}
		/>
	);
}
