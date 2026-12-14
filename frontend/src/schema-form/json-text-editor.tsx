// Written for this playground: small JSON textarea with local text state + parse errors.
import isEqual from "lodash.isequal";
import { useEffect, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";

type JsonTextEditorProps = {
	id: string;
	value: unknown;
	/** receives the parsed value (or undefined when emptied) */
	onValueChange: (value: unknown) => void;
	placeholder?: string;
};

export function JsonTextEditor({
	id,
	value,
	onValueChange,
	placeholder,
}: JsonTextEditorProps) {
	const stringify = (v: unknown) =>
		v === undefined ? "" : JSON.stringify(v, null, 2);
	const [text, setText] = useState(() => stringify(value));
	const [error, setError] = useState<string>();
	const lastParsed = useRef<{ v: unknown } | null>(null);

	useEffect(() => {
		// external change (not produced by our own typing): refresh the text
		if (lastParsed.current && isEqual(lastParsed.current.v, value)) {
			return;
		}
		setText(stringify(value));
		setError(undefined);
	}, [value]);

	return (
		<div className="flex flex-col gap-1">
			<Textarea
				id={id}
				rows={4}
				className="font-mono text-xs"
				value={text}
				placeholder={placeholder ?? "JSON value"}
				aria-invalid={error ? true : undefined}
				onChange={(e) => {
					const next = e.target.value;
					setText(next);
					if (next.trim() === "") {
						setError(undefined);
						lastParsed.current = { v: undefined };
						onValueChange(undefined);
						return;
					}
					try {
						const parsed = JSON.parse(next);
						setError(undefined);
						lastParsed.current = { v: parsed };
						onValueChange(parsed);
					} catch (err) {
						setError(err instanceof Error ? err.message : "Invalid JSON");
					}
				}}
			/>
			{error && (
				<p role="alert" className="text-destructive text-xs">
					Invalid JSON: {error}
				</p>
			)}
		</div>
	);
}
