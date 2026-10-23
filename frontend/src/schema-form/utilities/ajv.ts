// Shared Ajv instance (2020-12) + helpers. Written for this playground.
import Ajv2020, { type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import type { SchemaObject } from "../types/json-schema";

const ajv = new Ajv2020({
	allErrors: true,
	strict: false,
	validateFormats: true,
	// oneOf + discriminator: validate only the branch the tag selects (no noise from the others)
	discriminator: true,
});
addFormats(ajv);
// formats emitted by other generators that ajv-formats does not know
for (const name of ["json-string", "time-delta", "password"]) {
	ajv.addFormat(name, true);
}

/** ajv's `discriminator` option rejects `mapping` (pydantic emits it); the const tags suffice. */
export function withoutDiscriminatorMapping<T>(node: T): T {
	if (Array.isArray(node)) return node.map(withoutDiscriminatorMapping) as T;
	if (node && typeof node === "object") {
		const out: Record<string, unknown> = {};
		for (const [k, v] of Object.entries(node)) {
			if (k === "discriminator" && v && typeof v === "object") {
				const { mapping: _mapping, ...rest } = v as Record<string, unknown>;
				void _mapping;
				out[k] = rest;
			} else out[k] = withoutDiscriminatorMapping(v);
		}
		return out as T;
	}
	return node;
}

const rootCaches = new WeakMap<object, Map<string, ValidateFunction | null>>();
const rootless = new Map<string, ValidateFunction | null>();

function compileCached(
	cache: Map<string, ValidateFunction | null>,
	key: string,
	schema: object,
): ValidateFunction | null {
	if (cache.has(key)) {
		return cache.get(key) ?? null;
	}
	let fn: ValidateFunction | null = null;
	try {
		fn = ajv.compile(withoutDiscriminatorMapping(schema));
	} catch {
		fn = null;
	}
	cache.set(key, fn);
	return fn;
}

/**
 * Does `value` match `subSchema`? Refs in `subSchema` resolve against `root`'s
 * `$defs`/`definitions`. A schema that cannot compile counts as a match.
 */
export function matchesSchema(
	subSchema: SchemaObject,
	value: unknown,
	root?: SchemaObject,
): boolean {
	const key = JSON.stringify(subSchema);
	let fn: ValidateFunction | null;
	if (root && (root.$defs || root.definitions)) {
		let cache = rootCaches.get(root);
		if (!cache) {
			cache = new Map();
			rootCaches.set(root, cache);
		}
		fn = compileCached(cache, key, {
			...subSchema,
			$defs: root.$defs,
			definitions: root.definitions,
		});
	} else {
		fn = compileCached(rootless, key, subSchema);
	}
	return fn ? Boolean(fn(value)) : true;
}

export type ValidationIssue = {
	path: string[];
	message: string;
	keyword: string;
};

const compiledRoots = new WeakMap<object, ValidateFunction | null>();

function pointerToPath(pointer: string): string[] {
	return pointer
		.split("/")
		.slice(1)
		.map((s) => s.replace(/~1/g, "/").replace(/~0/g, "~"));
}

function capitalize(message: string): string {
	return message.charAt(0).toUpperCase() + message.slice(1);
}

export function validateValues(
	schema: SchemaObject,
	values: unknown,
): { valid: boolean; errors: ValidationIssue[] } {
	let fn = compiledRoots.get(schema);
	if (fn === undefined) {
		try {
			fn = ajv.compile(withoutDiscriminatorMapping(schema));
		} catch {
			fn = null;
		}
		compiledRoots.set(schema, fn);
	}
	if (!fn) {
		return { valid: true, errors: [] };
	}
	if (fn(values)) {
		return { valid: true, errors: [] };
	}

	const raw = (fn.errors ?? []).filter((e) => e.keyword !== "if");
	const issues: ValidationIssue[] = raw.map((e) => {
		const base = pointerToPath(e.instancePath);
		if (e.keyword === "required") {
			const missing = String((e.params as { missingProperty: string }).missingProperty);
			return {
				path: [...base, missing],
				message: "Required",
				keyword: "required",
			};
		}
		return {
			path: base,
			message: capitalize(e.message ?? "Invalid value"),
			keyword: e.keyword,
		};
	});

	// union keyword errors ("must match a schema in anyOf") are noise next to the branch errors
	const specific = issues.filter(
		(i) => i.keyword !== "anyOf" && i.keyword !== "oneOf",
	);
	const result = specific.length > 0 ? specific : issues;
	const seen = new Set<string>();
	const deduped = result.filter((i) => {
		const k = `${i.path.join("/")}|${i.message}`;
		if (seen.has(k)) return false;
		seen.add(k);
		return true;
	});
	return { valid: false, errors: deduped };
}
