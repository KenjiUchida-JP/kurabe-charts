const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export type Attributes = Readonly<Record<string, string | number>>;

/** Creates an element of the drawing. */
export type Draw = <Name extends keyof SVGElementTagNameMap>(
    name: Name,
    attributes: Attributes,
    text?: string,
) => SVGElementTagNameMap[Name];

export const drawIn =
    (document: Document): Draw =>
    (name, attributes, text) => {
        const element = document.createElementNS(SVG_NAMESPACE, name);
        for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
        if (text !== undefined) element.textContent = text;
        return element;
    };
