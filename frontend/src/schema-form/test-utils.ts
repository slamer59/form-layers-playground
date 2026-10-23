// Test helpers (jsdom polyfills + automatic cleanup). Written for this playground.
import { cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

class RO {
	observe() {}
	unobserve() {}
	disconnect() {}
}
globalThis.ResizeObserver ??= RO as never;
Element.prototype.scrollIntoView ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.releasePointerCapture ??= () => {};

afterEach(() => cleanup());

export function mockPointerEvents() {
	// base-ui / radix popups expect pointer capture APIs
	window.HTMLElement.prototype.hasPointerCapture ??= () => false;
	window.HTMLElement.prototype.setPointerCapture ??= () => {};
	window.HTMLElement.prototype.releasePointerCapture ??= () => {};
	window.HTMLElement.prototype.scrollIntoView ??= () => {};
}
