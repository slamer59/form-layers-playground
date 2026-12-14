// Wrapper-level accessibility repairs for the third-party @rjsf/shadcn theme (we cannot edit node_modules):
//  - the slider thumb (Radix, role=slider) has no accessible name: take the field's <label for=id>;
//  - the cmdk multi-select combobox points aria-controls at a listbox that is not rendered while closed/empty,
//    and its own label element is empty: drop the dangling reference (restored once the list exists) and name it
//    from the field label;
//  - the object title is an <h5> straight under the page <h1>: give it aria-level 2 (the heading order axe checks).
// Idempotent, so it can run on mount and from a MutationObserver without feedback loops.
import { useEffect, type RefObject } from "react"

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s*\*\s*$/, "").trim() || ""

export function repairRjsfA11y(root: HTMLElement) {
  for (const thumb of root.querySelectorAll<HTMLElement>('[role="slider"]:not([aria-label]):not([aria-labelledby])')) {
    const id = thumb.closest<HTMLElement>('[data-slot="slider"]')?.id
    const name = id ? text(root.querySelector(`label[for="${CSS.escape(id)}"]`)) : ""
    if (name) thumb.setAttribute("aria-label", name)
  }
  for (const box of root.querySelectorAll<HTMLElement>('[role="combobox"]')) {
    const own = box.getAttribute("aria-controls") ?? box.dataset.ariaControls
    if (own) {
      if (root.ownerDocument.getElementById(own)) {
        box.setAttribute("aria-controls", own); delete box.dataset.ariaControls
        if (box.dataset.wasExpanded) { box.setAttribute("aria-expanded", box.dataset.wasExpanded); delete box.dataset.wasExpanded }
      } else {
        // a combobox only needs aria-controls while expanded; with no list rendered it is collapsed
        box.removeAttribute("aria-controls"); box.dataset.ariaControls = own
        if (box.getAttribute("aria-expanded") === "true") { box.dataset.wasExpanded = "true"; box.setAttribute("aria-expanded", "false") }
      }
    }
    const labelled = box.getAttribute("aria-labelledby")
    if (!box.hasAttribute("aria-label") && !text(labelled ? root.ownerDocument.getElementById(labelled) : null)) {
      const field = box.closest("[cmdk-root]")?.parentElement?.parentElement
      const name = text(field?.querySelector(":scope > label"))
      if (name) { box.removeAttribute("aria-labelledby"); box.setAttribute("aria-label", name) }
    }
  }
  for (const h of root.querySelectorAll<HTMLElement>("h5:not([aria-level])")) h.setAttribute("aria-level", "2")
}

/** Run the repairs on mount and whenever the form DOM changes. */
export function useRjsfA11yRepairs(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = ref.current
    if (!root) return
    repairRjsfA11y(root)
    const mo = new MutationObserver(() => repairRjsfA11y(root))
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [ref])
}
