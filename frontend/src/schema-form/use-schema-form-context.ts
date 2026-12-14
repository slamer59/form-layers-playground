// Adapted from PrefectHQ/prefect (Apache-2.0), modified: no kinds, depth guard options.
import { createContext, useContext } from "react";
import type { SchemaObject } from "./types/json-schema";

export type SchemaFormContext = {
	schema: SchemaObject;
	skipDefaultValueInitialization?: boolean;
	/** nesting depth at which composite inputs start collapsed (lazy). Default 6. */
	collapseDepth?: number;
	/** nesting depth beyond which nothing is rendered. Default 24. */
	maxDepth?: number;
};

export const SchemaFormContext = createContext<SchemaFormContext | null>(null);

export function useSchemaFormContext() {
	const context = useContext(SchemaFormContext);

	if (!context) {
		throw new Error(
			"useSchemaFormContext must be used within a SchemaFormProvider",
		);
	}

	return context;
}

/** Current nesting depth of SchemaFormInput. */
export const DepthContext = createContext(0);
