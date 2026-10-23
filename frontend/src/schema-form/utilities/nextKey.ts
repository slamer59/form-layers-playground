// Written for this playground.
let counter = 0;
/** Stable React keys for locally-keyed rows (replaces the uuid dependency). */
export function nextKey(prefix = "k"): string {
	counter += 1;
	return `${prefix}${counter}`;
}
