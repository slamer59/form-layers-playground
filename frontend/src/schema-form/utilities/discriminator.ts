// Written for this playground: real `discriminator` unions.
import type { SchemaObject } from "../types/json-schema";
import { isArray, isRecord } from "./guards";
import { mergeSchemaPropertyDefinition } from "./mergeSchemaPropertyDefinition";

export type DiscriminatorBranch = {
	index: number;
	tag: string;
	schema: SchemaObject;
	label: string;
};

export function isDiscriminatedUnion(
	property: SchemaObject,
): property is SchemaObject & {
	discriminator: { propertyName: string; mapping?: Record<string, string> };
} {
	return (
		isRecord(property.discriminator) &&
		typeof property.discriminator.propertyName === "string" &&
		(isArray(property.oneOf) || isArray(property.anyOf))
	);
}

function tagFromBranch(branch: SchemaObject, propertyName: string): string | undefined {
	const prop = branch.properties?.[propertyName];
	if (!prop) return undefined;
	if (prop.const !== undefined) return String(prop.const);
	if (isArray(prop.enum) && prop.enum.length === 1) return String(prop.enum[0]);
	return undefined;
}

export function getDiscriminatorBranches(
	property: SchemaObject,
	root: SchemaObject,
): DiscriminatorBranch[] {
	if (!isDiscriminatedUnion(property)) return [];
	const { propertyName, mapping } = property.discriminator;
	const raw = property.oneOf ?? property.anyOf ?? [];

	return raw.map((member, index) => {
		const resolved = mergeSchemaPropertyDefinition(member, root);
		let tag = tagFromBranch(resolved, propertyName);
		if (tag === undefined && mapping && typeof member.$ref === "string") {
			tag = Object.entries(mapping).find(([, ref]) => ref === member.$ref)?.[0];
		}
		const fallback =
			typeof member.$ref === "string" ? member.$ref.split("/").pop() : undefined;
		const finalTag = tag ?? fallback ?? String(index);
		return {
			index,
			tag: finalTag,
			schema: resolved,
			label: resolved.title ?? finalTag,
		};
	});
}

/** Branch matching the current value's discriminator field (or undefined). */
export function selectDiscriminatorBranch(
	branches: DiscriminatorBranch[],
	propertyName: string,
	value: unknown,
): DiscriminatorBranch | undefined {
	if (!isRecord(value)) return undefined;
	const tag = value[propertyName];
	if (tag === undefined || tag === null) return undefined;
	return branches.find((b) => b.tag === String(tag));
}

/** The branch's schema without the (constant) discriminator field, for display. */
export function withoutDiscriminatorField(
	branch: SchemaObject,
	propertyName: string,
): SchemaObject {
	if (!branch.properties) return branch;
	const { [propertyName]: _omit, ...properties } = branch.properties;
	void _omit;
	return { ...branch, properties };
}
