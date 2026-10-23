// Adapted from PrefectHQ/prefect (Apache-2.0), modified: hand-written error types
// + conversion from the contract's flat `{path, message}` errors.
import { isRecord } from "../utilities/guards";

export type SchemaValueError = string;
export type SchemaValuePropertyError = {
	property: string;
	errors: SchemaFormErrors;
};
export type SchemaValueIndexError = {
	index: number;
	errors: SchemaFormErrors;
};
export type SchemaFormError =
	| SchemaValueError
	| SchemaValuePropertyError
	| SchemaValueIndexError;
export type SchemaFormErrors = SchemaFormError[];

/** Contract error shape: server and client validation. */
export type FieldError = { path: string[]; message: string };

export function isSchemaValueError(error: unknown): error is SchemaValueError {
	return typeof error === "string";
}

export function isSchemaValuePropertyError(
	error: unknown,
): error is SchemaValuePropertyError {
	return isRecord(error) && "property" in error;
}

export function isSchemaValueIndexError(
	error: unknown,
): error is SchemaValueIndexError {
	return isRecord(error) && "index" in error;
}

/**
 * Turn flat `{path, message}` errors into the nested structure the inputs consume.
 * Numeric path segments become index errors, the others property errors.
 */
export function toSchemaFormErrors(errors: FieldError[]): SchemaFormErrors {
	const root: SchemaFormErrors = [];

	for (const { path, message } of errors) {
		let level = root;

		for (const segment of path) {
			const isIndex = /^\d+$/.test(segment);
			let next = level.find((e): e is SchemaValuePropertyError | SchemaValueIndexError =>
				isIndex
					? isSchemaValueIndexError(e) && e.index === Number(segment)
					: isSchemaValuePropertyError(e) && e.property === segment,
			);

			if (!next) {
				next = isIndex
					? { index: Number(segment), errors: [] }
					: { property: segment, errors: [] };
				level.push(next);
			}

			level = next.errors;
		}

		if (!level.includes(message)) {
			level.push(message);
		}
	}

	return root;
}
