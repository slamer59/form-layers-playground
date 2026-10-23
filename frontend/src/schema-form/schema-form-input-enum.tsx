// Adapted from PrefectHQ/prefect (Apache-2.0), modified: shadcn Select / toggle chips instead of the Prefect combobox.
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import type { SchemaObject } from "./types/json-schema";
import type { PrimitiveProperty } from "./types/primitives";
import type { WithPrimitiveEnum } from "./types/schemas";

type SingleValueProps<T extends PrimitiveProperty> = {
	value: T | undefined;
	multiple: false;
	onValueChange: (value: T | undefined) => void;
};

type MultipleValueProps<T extends PrimitiveProperty> = {
	values: T[] | undefined;
	multiple: true;
	onValuesChange: (values: T[] | undefined) => void;
};

type SchemaFormInputEnumProps<T extends PrimitiveProperty> = {
	property: SchemaObject & WithPrimitiveEnum;
	id: string;
} & (SingleValueProps<T> | MultipleValueProps<T>);

export function SchemaFormInputEnum<T extends PrimitiveProperty>({
	property,
	id,
	...props
}: SchemaFormInputEnumProps<T>) {
	const options = property.enum as T[];

	const items = useMemo(
		() => options.map((value, index) => ({ value: String(index), label: String(value) })),
		[options],
	);

	if (props.multiple) {
		const values = props.values ?? [];
		const toggle = (value: T) => {
			const next = values.includes(value)
				? values.filter((v) => v !== value)
				: [...values, value];
			props.onValuesChange(next);
		};

		return (
			<div className="flex flex-wrap gap-1" id={id} role="group">
				{options.map((value) => {
					const selected = values.includes(value);
					return (
						<Button
							key={String(value)}
							type="button"
							size="sm"
							variant={selected ? "default" : "outline"}
							aria-pressed={selected}
							onClick={() => toggle(value)}
						>
							{String(value)}
						</Button>
					);
				})}
			</div>
		);
	}

	const selectedIndex = options.findIndex((v) => v === props.value);

	return (
		<Select
			items={items}
			value={selectedIndex >= 0 ? String(selectedIndex) : null}
			onValueChange={(key) => {
				if (key === null) {
					props.onValueChange(undefined);
					return;
				}
				props.onValueChange(options[Number(key)]);
			}}
		>
			<SelectTrigger id={id} className="w-full" aria-label={`Select ${property.title ?? ""}`.trim()}>
				<SelectValue placeholder="Select" />
			</SelectTrigger>
			<SelectContent>
				{items.map((item) => (
					<SelectItem key={item.value} value={item.value}>
						{item.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
