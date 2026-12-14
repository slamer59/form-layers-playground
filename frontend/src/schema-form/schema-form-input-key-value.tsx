// Written for this playground: dict[str, X] / additionalProperties editor (add/remove rows).
import isEqual from "lodash.isequal";
import { Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { SchemaFormInput } from "./schema-form-input";
import { SchemaFormPropertyErrors } from "./schema-form-property-errors";
import {
	isSchemaValuePropertyError,
	type SchemaFormErrors,
} from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import { useSchemaFormContext } from "./use-schema-form-context";
import { mergeSchemaPropertyDefinition } from "./utilities/mergeSchemaPropertyDefinition";
import { nextKey } from "./utilities/nextKey";

export type SchemaFormInputKeyValueProps = {
	values: Record<string, unknown>;
	onValuesChange: (values: Record<string, unknown> | undefined) => void;
	valueSchema: SchemaObject;
	/** keys owned by declared properties, not editable here */
	reservedKeys?: Set<string>;
	errors?: SchemaFormErrors;
};

type Row = { id: string; key: string; value: unknown };

function toRows(values: Record<string, unknown>, previous: Row[] = []): Row[] {
	const reuse = new Map(previous.map((r) => [r.key, r.id]));
	return Object.entries(values).map(([key, value]) => ({
		id: reuse.get(key) ?? nextKey("row"),
		key,
		value,
	}));
}

/** Rows -> object. Rows with an empty key or no value yet are not emitted. */
function toObject(rows: Row[]): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	for (const { key, value } of rows) {
		if (key !== "" && value !== undefined) {
			out[key] = value;
		}
	}
	return out;
}

export function SchemaFormInputKeyValue({
	values,
	onValuesChange,
	valueSchema,
	reservedKeys,
	errors = [],
}: SchemaFormInputKeyValueProps) {
	const { schema } = useSchemaFormContext();
	const resolved = mergeSchemaPropertyDefinition(valueSchema, schema);
	const [rows, setRows] = useState<Row[]>(() => toRows(values));

	// follow external changes (reset, server defaults ...) but keep half-edited rows
	useEffect(() => {
		if (!isEqual(toObject(rows), values)) {
			setRows((previous) => toRows(values, previous));
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [values]);

	function commit(next: Row[]) {
		setRows(next);
		const obj = toObject(next);
		onValuesChange(Object.keys(obj).length === 0 ? undefined : obj);
	}

	const duplicate = (row: Row) =>
		row.key !== "" &&
		(rows.some((r) => r.id !== row.id && r.key === row.key) ||
			Boolean(reservedKeys?.has(row.key)));

	function rowErrors(key: string): SchemaFormErrors {
		return errors
			.filter(isSchemaValuePropertyError)
			.filter((e) => e.property === key)
			.flatMap((e) => e.errors);
	}

	return (
		<Card className="flex flex-col gap-2 p-2" data-testid="key-value-editor">
			{rows.length === 0 && (
				<p className="text-sm text-muted-foreground italic">No entries</p>
			)}
			{rows.map((row) => (
				<div key={row.id} className="flex flex-col gap-1">
					<div className="grid grid-cols-[1fr_2fr_auto] items-start gap-2">
						<Input
							aria-label="Key"
							placeholder="key"
							value={row.key}
							aria-invalid={duplicate(row) || undefined}
							onChange={(e) =>
								commit(
									rows.map((r) =>
										r.id === row.id ? { ...r, key: e.target.value } : r,
									),
								)
							}
						/>
						<SchemaFormInput
							id={`${row.id}-value`}
							property={resolved}
							value={row.value}
							errors={[]}
							onValueChange={(value) =>
								commit(rows.map((r) => (r.id === row.id ? { ...r, value } : r)))
							}
						/>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label="Remove entry"
							onClick={() => commit(rows.filter((r) => r.id !== row.id))}
						>
							<Trash2 className="size-4" />
						</Button>
					</div>
					{duplicate(row) && (
						<p role="alert" className="text-destructive text-sm">
							Duplicate key
						</p>
					)}
					<SchemaFormPropertyErrors errors={rowErrors(row.key)} />
				</div>
			))}
			<div className="flex justify-end">
				<Button
					type="button"
					size="sm"
					variant="outline"
					onClick={() =>
						commit([...rows, { id: nextKey("row"), key: "", value: undefined }])
					}
				>
					<Plus /> Add entry
				</Button>
			</div>
		</Card>
	);
}
