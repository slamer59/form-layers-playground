// Written for this playground: real `discriminator` union selector.
// The branch is picked by the discriminator field's value (via mapping / const) and
// switching writes the new tag into that field.
import { Fragment, useMemo, useRef } from "react";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FieldSection } from "./field-section";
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

/** A branch preview has no value, so an Optional field would pick its null branch and print
 * "Property is type None". Flatten `anyOf [T, null]` for display in preview mode only. */
function previewBranchSchema(schema: SchemaObject): SchemaObject {
	const properties = schema.properties;
	if (!properties) return schema;
	return {
		...schema,
		properties: Object.fromEntries(
			Object.entries(properties).map(([name, prop]) => {
				if (!prop.anyOf) return [name, prop];
				const rest = prop.anyOf.filter((p) => p.type !== "null");
				if (rest.length !== 1) return [name, prop];
				const { anyOf: _drop, ...base } = prop;
				return [name, { ...base, ...rest[0] }];
			}),
		),
	};
}

export type SchemaFormInputDiscriminatedUnionProps = {
	value: unknown;
	property: SchemaObject & {
		discriminator: { propertyName: string; mapping?: Record<string, string> };
	};
	onValueChange: (value: unknown) => void;
	errors: SchemaFormErrors;
	/** "tabs" (default) keeps typed values of other branches in memory; "select" is a clean swap. */
	selector?: "tabs" | "select";
	/** Edit mode: stack every branch as its own section, no selector. */
	previewBranches?: boolean;
	id?: string;
};

export function SchemaFormInputDiscriminatedUnion({
	value,
	property,
	onValueChange,
	errors,
	selector = "tabs",
	previewBranches = false,
	id,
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
		const previous =
			selector === "select" ? {} : (remembered.current.get(tag) ?? {});
		onValueChange({ ...previous, [propertyName]: tag });
	}

	const displayed = useMemo(
		() => (selected ? withoutDiscriminatorField(selected.schema, propertyName) : undefined),
		[selected, propertyName],
	);

	if (previewBranches) {
		// Edit mode: every branch is its own section, in `oneOf` order, with its real fields and
		// layout. The subtree is inert at the editor layer; values stay visible.
		return (
			<div className="flex flex-col" data-testid="union-preview">
				{branches.map((branch, index) => {
					const schema = previewBranchSchema(
						withoutDiscriminatorField(branch.schema, propertyName),
					);
					const branchValue =
						selected?.tag === branch.tag && isRecord(value) ? value : {};
					return (
						<Fragment key={branch.tag}>
							{index > 0 && <Separator className="my-3" />}
							<FieldSection title={branch.label} className="bg-muted/40">
								<SchemaFormProperty
									value={branchValue}
									property={schema}
									onValueChange={(next) =>
										onValueChange({
											...(isRecord(next) ? next : {}),
											[propertyName]: branch.tag,
										})
									}
									errors={errors}
									showLabel={false}
									nested={false}
									required={false}
								/>
							</FieldSection>
						</Fragment>
					);
				})}
			</div>
		);
	}

	if (selector === "select") {
		const tagTitle = branches[0]?.schema.properties?.[propertyName]?.title;
		const label = typeof tagTitle === "string" ? tagTitle : propertyName;
		const labels = Object.fromEntries(branches.map((b) => [b.tag, b.label]));
		return (
			<FieldSection title={selected?.label}>
				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-2">
						<Label htmlFor={id}>{label}</Label>
						<Select
							value={selected ? selectedTag : null}
							onValueChange={(tag) => tag && onSelect(String(tag))}
						>
							<SelectTrigger id={id} className="w-full" aria-label={label}>
								<SelectValue>
									{(tag: string | null) =>
										tag ? (
											(labels[tag] ?? tag)
										) : (
											<span className="text-muted-foreground">{`Choose a ${label.toLowerCase()}`}</span>
										)
									}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								{branches.map((branch) => (
									<SelectItem key={branch.tag} value={branch.tag}>
										{branch.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					{displayed && (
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
					)}
				</div>
			</FieldSection>
		);
	}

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
					<FieldSection title={selected?.label}>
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
					</FieldSection>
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
