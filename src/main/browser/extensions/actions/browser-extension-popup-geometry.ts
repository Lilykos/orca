import type { BrowserExtensionAnchorRect } from '#shared/browser/extensions/browser-extension-toolbar-types'

type Rect = { x: number; y: number; width: number; height: number }
type Size = { width: number; height: number }

/** Chrome's action popup limits, for a page at 100% zoom. */
const BROWSER_EXTENSION_POPUP_MIN: Size = { width: 25, height: 25 }
export const BROWSER_EXTENSION_POPUP_MAX: Size = { width: 800, height: 600 }
const ANCHOR_GAP_PX = 2

/**
 * The window size for a page measured in CSS pixels. The maximum scales with the page's zoom so a
 * zoomed popup still fits, but never grows past the work area.
 */
export function clampBrowserExtensionPopupSize(
  size: Size,
  zoomFactor: number,
  workArea: Size
): Size {
  const fit = (side: keyof Size): number => {
    const min = BROWSER_EXTENSION_POPUP_MIN[side]
    const max = BROWSER_EXTENSION_POPUP_MAX[side]
    const scaled = Math.min(max, size[side]) * zoomFactor
    const limited = Math.min(scaled, Math.max(max, workArea[side]))
    // Why round up: a fraction short adds scrollbars. The slack absorbs float noise, which would grow 100vh pages.
    return Math.max(min, Math.ceil(limited - 0.001))
  }
  return { width: fit('width'), height: fit('height') }
}

/** A renderer CSS-pixel rect in screen coordinates, given the window's content bounds and zoom. */
export function anchorToScreen(
  anchor: BrowserExtensionAnchorRect,
  contentBounds: Rect,
  zoomFactor: number
): Rect {
  return {
    x: Math.round(contentBounds.x + anchor.x * zoomFactor),
    y: Math.round(contentBounds.y + anchor.y * zoomFactor),
    width: Math.round(anchor.width * zoomFactor),
    height: Math.round(anchor.height * zoomFactor)
  }
}

/**
 * Below the button with right edges aligned (Chrome's toolbar bubble), kept inside the work
 * area; flips above the button when there is no room below.
 */
export function placeBrowserExtensionPopup(anchor: Rect, size: Size, workArea: Rect): Rect {
  const workRight = workArea.x + workArea.width
  const workBottom = workArea.y + workArea.height
  const x = Math.max(
    workArea.x,
    Math.min(anchor.x + anchor.width - size.width, workRight - size.width)
  )
  const below = anchor.y + anchor.height + ANCHOR_GAP_PX
  const above = anchor.y - ANCHOR_GAP_PX - size.height
  const y =
    below + size.height <= workBottom || above < workArea.y
      ? Math.max(workArea.y, Math.min(below, workBottom - size.height))
      : above
  return { x, y, width: size.width, height: size.height }
}
