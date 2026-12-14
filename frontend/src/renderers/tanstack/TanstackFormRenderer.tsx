// TanStack Form driven renderer: the copied Prefect schema form (src/schema-form) + our uischema.
import { useForm, useStore } from "@tanstack/react-form";
import isEqual from "lodash.isequal";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SchemaForm } from "@/schema-form/schema-form";
import {
	type FieldError,
	toSchemaFormErrors,
} from "@/schema-form/types/errors";
import type { JsonSchema } from "@/schema-form/types/json-schema";
import { validateValues } from "@/schema-form/utilities/ajv";
import {
	buildDisplaySchema,
	evaluateHidden,
	type UiSchema,
	withHiddenDefaults,
} from "./uischema";

export type TanstackFormRendererProps = {
	/** JSON Schema 2020-12 (pydantic `model_json_schema()` after resolve()). */
	schema: JsonSchema;
	/** JSON Forms-style uischema; optional (without it every property is shown in schema order). */
	uischema?: UiSchema;
	/** Current form value (controlled). */
	value?: Record<string, unknown>;
	/** Called with the whole value on every edit (and when hidden defaults are applied). */
	onChange?: (value: Record<string, unknown>) => void;
	/** External (server) errors, displayed on the matching field. */
	errors?: FieldError[];
	/** When provided a Submit button is rendered. `valid` is the client-side ajv verdict. */
	onSubmit?: (value: Record<string, unknown>, info: { valid: boolean }) => void;
};

const NO_ERRORS: FieldError[] = [];
const EMPTY: Record<string, unknown> = {};

export function TanstackFormRenderer({
	schema,
	uischema,
	value,
	onChange,
	errors = NO_ERRORS,
	onSubmit,
}: TanstackFormRendererProps) {
	const [submitted, setSubmitted] = useState(false);
	const onChangeRef = useRef(onChange);
	onChangeRef.current = onChange;
	const onSubmitRef = useRef(onSubmit);
	onSubmitRef.current = onSubmit;

	const form = useForm({
		defaultValues: { value: value ?? EMPTY },
		onSubmit: ({ value: v }) => {
			onSubmitRef.current?.(v.value, {
				valid: validateValues(schema, v.value).valid,
			});
		},
	});

	const current = useStore(form.store, (s) => s.values.value);

	// controlled value: follow the parent when it differs from the form state
	useEffect(() => {
		if (value !== undefined && !isEqual(value, form.state.values.value)) {
			form.setFieldValue("value", value);
		}
	}, [value, form]);

	// uischema: hidden controls (options.hidden / SHOW rules against the live values)
	const hidden = useMemo(
		() => evaluateHidden(uischema, current, schema),
		[uischema, current, schema],
	);
	const hiddenKey = hidden.join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: hiddenKey stands for `hidden`
	const displaySchema = useMemo(
		() => buildDisplaySchema(schema, uischema, hidden),
		[schema, uischema, hiddenKey],
	);

	// hidden fields keep their default
	useEffect(() => {
		const filled = withHiddenDefaults(schema, hidden, current);
		if (filled !== current) {
			form.setFieldValue("value", filled);
			onChangeRef.current?.(filled);
		}
	}, [schema, hidden, current, form]);

	// errors: client (ajv, on change) + external
	const allErrors = useMemo(() => {
		const client = validateValues(schema, current).errors.filter(
			(issue) => submitted || issue.keyword !== "required",
		);
		const merged: FieldError[] = [
			...client.map(({ path, message }) => ({ path, message })),
			...errors,
		].filter((e) => {
			const p = e.path.join("/");
			return !hidden.some((h) => p === h || p.startsWith(`${h}/`));
		});
		return toSchemaFormErrors(merged);
	}, [schema, current, errors, submitted, hidden]);

	return (
		<form
			className="flex flex-col gap-4"
			noValidate
			onSubmit={(e) => {
				e.preventDefault();
				e.stopPropagation();
				setSubmitted(true);
				void form.handleSubmit();
			}}
		>
			<form.Field name="value">
				{(field) => (
					<SchemaForm
						schema={displaySchema}
						values={field.state.value}
						errors={allErrors}
						onValuesChange={(next) => {
							field.handleChange(next);
							onChangeRef.current?.(next);
						}}
					/>
				)}
			</form.Field>
			{onSubmit && (
				<div className="flex justify-end">
					<Button type="submit">Submit</Button>
				</div>
			)}
		</form>
	);
}
