// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { Input } from "@/components/ui/input";

type SchemaFormInputStringFormatDateProps = {
	value: string | undefined;
	onValueChange: (value: string | undefined) => void;
	id: string;
};

export function SchemaFormInputStringFormatDate({
	value,
	onValueChange,
	id,
}: SchemaFormInputStringFormatDateProps) {
	return (
		<Input
			id={id}
			type="date"
			value={value ?? ""}
			onChange={(e) => onValueChange(e.target.value || undefined)}
		/>
	);
}
