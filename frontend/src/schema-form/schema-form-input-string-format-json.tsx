// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Textarea } from "@/components/ui/textarea";

export type SchemaFormInputStringFormatJsonProps = {
	value: string | undefined;
	onValueChange: (value: string | undefined) => void;
	id: string;
};

export function SchemaFormInputStringFormatJson({
	value,
	onValueChange,
	id,
}: SchemaFormInputStringFormatJsonProps) {
	return (
		<Textarea
			id={id}
			rows={4}
			className="font-mono text-xs"
			value={value ?? ""}
			onChange={(e) => onValueChange(e.target.value || undefined)}
		/>
	);
}
