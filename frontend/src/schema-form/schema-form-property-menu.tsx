// Adapted from PrefectHQ/prefect (Apache-2.0), modified: no Prefect kinds; default / clear actions only.
import { MoreVertical } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type SchemaFormPropertyMenuProps = {
	value: unknown;
	onValueChange: (value: unknown) => void;
	children?: ReactNode;
	defaultValue?: unknown;
	hasDefaultValue?: boolean;
	allowClear?: boolean;
};

export const SchemaFormPropertyMenu = ({
	value,
	onValueChange,
	children,
	defaultValue,
	hasDefaultValue,
	allowClear,
}: SchemaFormPropertyMenuProps) => {
	const [open, setOpen] = useState(false);

	const isDefaultValueDisabled =
		!hasDefaultValue || JSON.stringify(value) === JSON.stringify(defaultValue);

	const hasItems = hasDefaultValue || allowClear || children;
	if (!hasItems) {
		return null;
	}

	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<DropdownMenuTrigger
				render={<Button variant="ghost" size="icon" data-open={open} />}
			>
				<span className="sr-only">Open menu</span>
				<MoreVertical className="size-4" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{hasDefaultValue && (
					<DropdownMenuItem
						onClick={() => onValueChange(defaultValue)}
						disabled={isDefaultValueDisabled}
					>
						Use default value
					</DropdownMenuItem>
				)}
				{allowClear && (
					<DropdownMenuItem onClick={() => onValueChange(undefined)}>
						Clear value
					</DropdownMenuItem>
				)}
				{children && (hasDefaultValue || allowClear) && <DropdownMenuSeparator />}
				{children}
			</DropdownMenuContent>
		</DropdownMenu>
	);
};
