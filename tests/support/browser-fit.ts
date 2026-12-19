// Whether a screen fits a phone (NF-1), for the browser tests (TF-13): nothing
// on it is cut off at the right edge or makes the whole page scroll sideways.
// The page hides what runs past the screen (`overflow-x: hidden` on html and
// body), so the page's own width can't tell: every visible element and piece
// of text is measured instead. Content inside a box that scrolls sideways on
// its own (a table or a code block) may run past it; that box itself must fit.

import type { Page } from "@playwright/test";

/**
 * What runs past the screen's right edge outside a box that scrolls on its
 * own, each as its tag, classes, start of text and right edge in pixels
 * (e.g. `code.language-json "{" right=852`). Empty when the screen fits.
 */
export function cutOff(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    // Where the page is scrolled to sideways, should anything have scrolled it.
    const scrolled = window.scrollX + document.body.scrollLeft;
    const scrollsOnItsOwn = (element: Element) => ["auto", "scroll"].includes(getComputedStyle(element).overflowX);
    const insideScrollingBox = (element: Element) => {
      for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
        if (scrollsOnItsOwn(box)) return true;
      }
      return false;
    };
    const found: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node instanceof Element ? node : node.parentElement;
      if (!element || getComputedStyle(element).visibility !== "visible") continue;
      let box: DOMRect;
      if (node instanceof Element) box = node.getBoundingClientRect();
      else {
        const range = document.createRange();
        range.selectNodeContents(node);
        box = range.getBoundingClientRect();
      }
      if (box.width === 0 || box.height === 0) continue;
      const right = box.right + scrolled;
      // Half a pixel for sub-pixel layout.
      if (right <= screen + 0.5) continue;
      // Text is measured as its own box: a text node is "inside" its element.
      if (node instanceof Element ? insideScrollingBox(node) : scrollsOnItsOwn(element) || insideScrollingBox(element))
        continue;
      const classes = [...element.classList].map((name) => `.${name}`).join("");
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
      found.push(
        `${node instanceof Element ? "" : "text in "}${element.localName}${classes} "${text}" right=${Math.round(right)}`,
      );
    }
    return found;
  });
}
