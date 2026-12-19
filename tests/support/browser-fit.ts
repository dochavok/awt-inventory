// Whether a screen fits a phone (NF-1), for the browser tests (TF-13): nothing
// on it is cut off at either edge or makes the whole page scroll sideways.
// The page hides what runs past the screen (`overflow-x: hidden` on html and
// body), so the page's own width can't tell: every visible element and piece
// of text is measured instead. Content inside a box that scrolls sideways on
// its own (a table or a code block) may run past it; that box itself must fit.
//
// Not checked: text clipped inside a box narrower than the screen (`overflow:
// hidden`, an ellipsis), and a box that only scrolls up and down: setting
// `overflow-y` alone makes `overflow-x` auto too, so what's inside it counts as
// scrolling on its own. The app has neither today.

import type { Page } from "@playwright/test";

/**
 * What runs past the screen's left or right edge outside a box that scrolls on
 * its own, each as its tag, classes, start of text and edges in pixels
 * (e.g. `text in span.name "Aldricthewanderer…" left=16 right=866`). Empty when
 * the screen fits.
 */
export function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    // Where the page is scrolled to sideways, should anything have scrolled it.
    const scrolled = window.scrollX + document.body.scrollLeft;
    /** Whether `box` or a box around it, below the body, scrolls sideways on its own. */
    const insideScrollingBox = (box: Element | null) => {
      for (; box && box !== document.body; box = box.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(box).overflowX)) return true;
      }
      return false;
    };
    const found: string[] = [];
    // An element's own box; text's box is a range around it (a range around an
    // element would take in everything inside it, even what scrolls within it).
    const range = document.createRange();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const isText = !(node instanceof Element);
      const element = node instanceof Element ? node : node.parentElement;
      if (!element || getComputedStyle(element).visibility !== "visible") continue;
      if (isText) range.selectNodeContents(node);
      const box = isText ? range.getBoundingClientRect() : element.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const left = box.left + scrolled;
      const right = box.right + scrolled;
      // Half a pixel for sub-pixel layout.
      if ((left >= -0.5 && right <= screen + 0.5) || insideScrollingBox(node.parentElement)) continue;
      const classes = [...element.classList].map((name) => `.${name}`).join("");
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
      found.push(
        `${isText ? "text in " : ""}${element.localName}${classes} "${text}" left=${Math.round(left)} right=${Math.round(right)}`,
      );
    }
    return found;
  });
}
