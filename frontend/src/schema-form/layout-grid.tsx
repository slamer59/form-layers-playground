// Written for this playground: row/column layout shared by the three renderers.
// A row is `columns` equal cells; a cell may span several. Always one column on phones (<= 560px).
import type { CSSProperties, ReactNode } from "react";
import type { SchemaObject } from "./types/json-schema";
import { isArray, isRecord } from "./utilities/guards";

export type LayoutRow = { columns: number; fields: string[] };

/** `x-ui.layout` on an object schema: rows of field names (same shape as FormOverlay.layout). */
export function readLayout(property: SchemaObject): LayoutRow[] | undefined {
	const ext = property["x-ui"];
	if (!isRecord(ext) || !isArray(ext.layout)) return undefined;
	const rows = (ext.layout as unknown[]).filter(isRecord).map((r) => ({
		columns: clampColumns(r.columns),
		fields: isArray(r.fields) ? (r.fields as unknown[]).map(String) : [],
	}));
	return rows.length > 0 ? rows : undefined;
}

/** `x-ui.span` on a property schema (1 when absent). */
export function readSpan(property: SchemaObject | undefined): number {
	const ext = property?.["x-ui"];
	const span = isRecord(ext) ? Number(ext.span) : 1;
	return Number.isFinite(span) && span >= 1 ? Math.floor(span) : 1;
}

export function clampColumns(n: unknown): number {
	const v = Math.floor(Number(n));
	return Number.isFinite(v) ? Math.min(Math.max(v, 1), 4) : 1;
}

type CssVars = CSSProperties & Record<`--${string}`, string>;

/** Grid with `columns` equal columns above 560px, a single column below. */
export function GridRow({ columns, children }: { columns: number; children: ReactNode }) {
	const style: CssVars = { "--cols": `repeat(${columns}, minmax(0, 1fr))` };
	return (
		<div
			data-testid="layout-row"
			data-columns={columns}
			className="hidden gap-4 has-[>:not(:empty)]:grid grid-cols-1 min-[561px]:grid-cols-(--cols)"
			style={style}
		>
			{children}
		</div>
	);
}

export function GridCell({ span, children }: { span: number; children: ReactNode }) {
	const style: CssVars = { "--span": `span ${span}` };
	return (
		<div className="min-w-0 empty:hidden min-[561px]:col-(--span)" style={style}>
			{children}
		</div>
	);
}
