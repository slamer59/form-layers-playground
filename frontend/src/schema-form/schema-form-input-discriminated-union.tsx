// Written for this playground: real `discriminator` union selector.
// The branch is picked by the discriminator field's value (via mapping / const) and
// switching writes the new tag into that field.
import { useMemo, useRef } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SchemaFormProperty } from "./schema-form-property";
import type { SchemaFormErrors } from "./types/errors";
import type { SchemaObject } from "./types/json-schema";
import { useSchemaFormContext } from "./use-schema-form-context";
import {
	getDiscriminatorBranches,
	selectDiscriminatorBranch,
	withoutDiscriminatorField,
} from "./utilities/discriminator";
import { isRecord } from "./utilities/guards";

export type SchemaFormInputDiscriminatedUnionProps = {
	value: unknown;
	property: SchemaObject & {
		discriminator: { propertyName: string; mapping?: Record<string, string> };
	};
	onValueChange: (value: unknown) => void;
	errors: SchemaFormErrors;
};

export function SchemaFormInputDiscriminatedUnion({
	value,
	property,
	onValueChange,
	errors,
}: SchemaFormInputDiscriminatedUnionProps) {
	const { schema } = useSchemaFormContext();
	const { propertyName } = property.discriminator;
	const branches = useMemo(
		() => getDiscriminatorBranches(property, schema),
		[property, schema],
	);
	// values typed into a branch survive switching away and back
	const remembered = useRef(new Map<string, Record<string, unknown>>());

	const selected = selectDiscriminatorBranch(branches, propertyName, value);
	const selectedTag = selected?.tag ?? "";

	function onSelect(tag: string) {
		if (isRecord(value) && selected) {
			remembered.current.set(selected.tag, value);
		}
		const previous = remembered.current.get(tag) ?? {};
		onValueChange({ ...previous, [propertyName]: tag });
	}

	const displayed = useMemo(
		() => (selected ? withoutDiscriminatorField(selected.schema, propertyName) : undefined),
		[selected, propertyName],
	);

	return (
		<Tabs value={selectedTag} onValueChange={(tag) => onSelect(String(tag))}>
			<TabsList aria-label={`Select ${propertyName}`}>
				{branches.map((branch) => (
					<TabsTrigger key={branch.tag} value={branch.tag}>
						{branch.label}
					</TabsTrigger>
				))}
			</TabsList>
			{displayed && (
				<TabsContent value={selectedTag}>
					<SchemaFormProperty
						key={selectedTag}
						value={value}
						property={displayed}
						onValueChange={onValueChange}
						errors={errors}
						showLabel={false}
						nested={false}
						required={false}
					/>
				</TabsContent>
			)}
			{!displayed && (
				<p className="text-sm text-muted-foreground">
					Choose a {propertyName} to continue.
				</p>
			)}
		</Tabs>
	);
}
