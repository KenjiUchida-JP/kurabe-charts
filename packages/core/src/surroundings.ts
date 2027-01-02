/** The element and everything around it on the screen, also through slots and out of shadow trees. */
export const selfAndAncestors = (element: Element | null): Element[] => {
    const found: Element[] = [];
    for (let next = element; next; ) {
        found.push(next);
        next = next.assignedSlot ?? next.parentElement ?? (next.parentNode as Partial<ShadowRoot> | null)?.host ?? null;
    }
    return found;
};

/** Whether the element is the base of the positions of the fixed elements inside it. */
const holdsFixed = (style: CSSStyleDeclaration): boolean =>
    [style.transform, style.translate, style.rotate, style.scale, style.perspective, style.filter, style.backdropFilter, style.offsetPath].some(
        (value) => value && value !== 'none',
    ) ||
    style.transformStyle === 'preserve-3d' ||
    /layout|paint|strict|content/.test(style.contain) ||
    /transform|translate|rotate|scale|perspective|filter|contain|offset-path/.test(style.willChange) ||
    style.contentVisibility === 'auto';

const isOnTopLayer = (element: Element): boolean =>
    [':modal', ':popover-open'].some((selector) => {
        try {
            return element.matches(selector);
        } catch {
            // The browser does not know the selector, so it has no such element.
            return false;
        }
    });

const isVisibleOverflow = (overflow: string): boolean => overflow === 'visible' || overflow === '';

/**
 * The part of the window in which nothing cuts off a descendant of `parent` that has the CSS `position`.
 * Elements that are drawn on top and `clip-path` are not looked at.
 */
export const visibleArea = (parent: Element, position: string) => {
    const document = parent.ownerDocument;
    const view = document.defaultView;
    const root = document.documentElement;
    const visual = view?.visualViewport;
    let left = visual?.offsetLeft ?? 0;
    let top = visual?.offsetTop ?? 0;
    let right = left + (visual?.width ?? root.clientWidth);
    let bottom = top + (visual?.height ?? root.clientHeight);
    // The overflow of the body belongs to the window while the root element leaves its own visible.
    const rootStyle = view?.getComputedStyle(root);
    const bodyIsWindow = isVisibleOverflow(rootStyle?.overflowX ?? '') && isVisibleOverflow(rootStyle?.overflowY ?? '');

    for (const element of selfAndAncestors(parent)) {
        if (element === root) break;
        const style = view?.getComputedStyle(element);
        if (!style || style.display === 'contents') continue;
        // An absolute or fixed element is not cut off by what is around it but is not the base of its position.
        if (holdsFixed(style) || (position !== 'fixed' && (position !== 'absolute' || style.position !== 'static'))) {
            position = style.position;
            if (style.display !== 'inline' && !(element === document.body && bodyIsWindow)) {
                const paints = /paint|strict|content/.test(style.contain) || style.contentVisibility === 'auto';
                const rect = element.getBoundingClientRect();
                // Only the inside of the borders and the scroll bars shows the content. They are taken off the box on
                // the screen, at the scale of the element. Elements of SVG have neither.
                const { offsetWidth = 0, offsetHeight = 0, clientLeft, clientTop, clientWidth, clientHeight } = element as HTMLElement;
                const scaleX = offsetWidth ? rect.width / offsetWidth : 0;
                const scaleY = offsetHeight ? rect.height / offsetHeight : 0;
                if (paints || !isVisibleOverflow(style.overflowX)) {
                    left = Math.max(left, rect.left + clientLeft * scaleX);
                    right = Math.min(right, rect.right - (offsetWidth - clientLeft - clientWidth) * scaleX);
                }
                if (paints || !isVisibleOverflow(style.overflowY)) {
                    top = Math.max(top, rect.top + clientTop * scaleY);
                    bottom = Math.min(bottom, rect.bottom - (offsetHeight - clientTop - clientHeight) * scaleY);
                }
            }
        }
        if (isOnTopLayer(element)) break;
    }
    return { left, top, right, bottom };
};
