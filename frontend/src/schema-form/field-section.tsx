import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type FieldSectionProps = {
	title?: string;
	children: ReactNode;
	className?: string;
	id?: string;
};

/**
 * A visible section for nested objects and discriminated-union branches: one value tree, one
 * submit. The fieldset is the box; the legend is the section title (omitted when empty).
 */
export function FieldSection({ title, children, className, id }: FieldSectionProps) {
	const generatedId = useId();
	const legendId = id ?? generatedId;
	const hasTitle = Boolean(title && title.trim());

	return (
		<fieldset
			data-slot="field-section"
			className={cn("rounded-lg border p-4", className)}
			aria-labelledby={hasTitle ? legendId : undefined}
		>
			{hasTitle && (
				<legend id={legendId} className="px-1 text-sm font-medium">
					{title}
				</legend>
			)}
			{children}
		</fieldset>
	);
}
