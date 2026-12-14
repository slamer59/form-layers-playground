// Adapted from PrefectHQ/prefect (Apache-2.0), modified.
import { format, isValid, parseISO } from "date-fns";
import { Input } from "@/components/ui/input";

type SchemaFormInputStringFormatDateTimeProps = {
	value: string | undefined;
	onValueChange: (value: string | undefined) => void;
	id: string;
};

const localFormat = "yyyy-MM-dd'T'HH:mm";

export function SchemaFormInputStringFormatDateTime({
	value,
	onValueChange,
	id,
}: SchemaFormInputStringFormatDateTimeProps) {
	const parsed = value ? parseISO(value) : undefined;
	const local = parsed && isValid(parsed) ? format(parsed, localFormat) : "";

	return (
		<Input
			id={id}
			type="datetime-local"
			value={local}
			onChange={(e) => {
				if (!e.target.value) {
					onValueChange(undefined);
					return;
				}
				const date = new Date(e.target.value);
				onValueChange(isValid(date) ? date.toISOString() : undefined);
			}}
		/>
	);
}
