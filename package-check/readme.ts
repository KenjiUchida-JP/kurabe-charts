/**
 * Takes the code block that follows a marker comment such as `<!-- example: core -->`. The markers are invisible
 * when the README is rendered. The block is returned exactly as written, so the check runs the code that readers copy.
 */
export const extractExample = (markdown: string, name: string): string => {
    const marker = `<!-- example: ${name} -->`;
    const lines = markdown.split('\n');
    const positions = lines.flatMap((line, index) => (line.trim() === marker ? [index] : []));
    if (positions.length === 0) throw new Error(`The README has no ${marker} marker.`);
    if (positions.length > 1) throw new Error(`The README has the ${marker} marker more than once.`);

    let index = (positions[0] ?? 0) + 1;
    while (lines[index]?.trim() === '') index += 1;
    const fence = /^(`{3,})[a-z]+\s*$/.exec(lines[index] ?? '');
    if (fence === null) throw new Error(`The ${marker} marker must be followed by a code block.`);
    const end = lines.findIndex((line, position) => position > index && line.trim() === fence[1]);
    if (end === -1) throw new Error(`The code block after ${marker} is not closed.`);
    return `${lines.slice(index + 1, end).join('\n')}\n`;
};

/** Removes the lines that only hold a comment, which the Japanese README translates, and the blank lines around them. */
export const codeWithoutComments = (code: string): string =>
    code
        .split('\n')
        .filter((line) => line.trim() !== '' && !line.trim().startsWith('//'))
        .join('\n')
        .concat('\n');

/** Checks that a README states the React versions that the package asks for, written as the range of its manifest. */
export const checkStatedReactRange = (markdown: string, range: string): string[] =>
    markdown.includes(`\`react@${range}\``)
        ? []
        : [`The README does not state \`react@${range}\`, the React versions that the package asks for.`];

/**
 * The targets of the links and images of a Markdown document, including reference definitions and HTML. Code is left out,
 * because brackets in it are not links.
 */
export const linkTargets = (markdown: string): string[] => {
    const text = markdown.replace(/^ {0,3}(`{3,}|~{3,})[\s\S]*?^ {0,3}\1/gm, '').replace(/`[^`\n]*`/g, '');
    const patterns = [/\]\(\s*<?([^)\s>]+)/g, /^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm, /\b(?:href|src|srcset)\s*=\s*["']([^"'\s]+)/g];
    return patterns
        .flatMap((pattern) => [...text.matchAll(pattern)])
        .sort((a, b) => a.index - b.index)
        .map((match) => match[1] ?? '');
};

/** Checks that the README of a package has the examples of the README of the repository, exactly as written there. */
export const checkSameExamples = (packaged: string, repository: string, names: readonly string[]): string[] =>
    names.flatMap((name) => {
        try {
            return extractExample(packaged, name) === extractExample(repository, name)
                ? []
                : [`The ${name} example differs from the one of README.md.`];
        } catch (error) {
            return [error instanceof Error ? error.message : String(error)];
        }
    });
