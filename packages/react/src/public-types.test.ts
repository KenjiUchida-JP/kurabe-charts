import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import * as entry from './index.js';

const pathOf = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

const reactSource = pathOf('./');
const reactEntry = `${reactSource}index.ts`;
const coreSource = pathOf('../../core/src/');
const coreEntry = `${coreSource}index.ts`;

/**
 * Compares the types of core that the entry of the react package exports with the ones that its props are made of.
 * `changes` replaces sources in memory, by path.
 */
const analyze = (changes: Readonly<Record<string, (source: string) => string>> = {}) => {
    // Core is read from its source, so that the test does not need a build first.
    const options: ts.CompilerOptions = {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        paths: { '@kurabe-charts/core': [coreEntry] },
        types: [],
        strict: true,
        noEmit: true,
    };
    const host = ts.createCompilerHost(options);
    const readFile = host.readFile.bind(host);
    host.readFile = (path) => {
        const source = readFile(path);
        const change = changes[path];
        return source === undefined || change === undefined ? source : change(source);
    };
    const program = ts.createProgram([reactEntry, coreEntry], options, host);
    const checker = program.getTypeChecker();

    const resolve = (symbol: ts.Symbol): ts.Symbol => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);

    const exportsOf = (path: string): readonly ts.Symbol[] => {
        const source = program.getSourceFile(path);
        const module = source && checker.getSymbolAtLocation(source);
        if (!module) throw new Error(`${path} is not a module of the program.`);
        return checker.getExportsOfModule(module);
    };

    const isIn = (folder: string, declaration: ts.Declaration): boolean => declaration.getSourceFile().fileName.startsWith(folder);
    const isFromCore = (symbol: ts.Symbol): boolean => symbol.declarations?.some((declaration) => isIn(coreSource, declaration)) ?? false;

    // It follows the types as they are written, and an indexed access such as `LineChartOptions['series']` leads to the
    // property only, not to the whole object type.
    const used = new Set<string>();
    const visited = new Set<ts.Symbol>();

    const follow = (symbol: ts.Symbol): void => {
        if (visited.has(symbol)) return;
        visited.add(symbol);
        if (isFromCore(symbol) && symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) used.add(symbol.name);
        for (const declaration of symbol.declarations ?? []) {
            if (isIn(coreSource, declaration) || isIn(reactSource, declaration)) visit(declaration);
        }
    };

    const visit = (node: ts.Node): void => {
        if (ts.isIndexedAccessTypeNode(node)) {
            const index = node.indexType;
            if (!ts.isLiteralTypeNode(index) || !ts.isStringLiteral(index.literal)) {
                throw new Error(`The test cannot follow ${node.getText()}. Index with a property name.`);
            }
            const property = checker.getPropertyOfType(checker.getTypeFromTypeNode(node.objectType), index.literal.text);
            for (const declaration of property?.declarations ?? []) visit(declaration);
            return;
        }
        const name = ts.isTypeReferenceNode(node) ? node.typeName : ts.isExpressionWithTypeArguments(node) ? node.expression : undefined;
        const symbol = name && checker.getSymbolAtLocation(name);
        if (symbol) follow(resolve(symbol));
        ts.forEachChild(node, visit);
    };

    for (const exported of exportsOf(reactEntry)) {
        if (!exported.name.endsWith('Props')) continue;
        for (const declaration of resolve(exported).declarations ?? []) visit(declaration);
    }

    const exported = new Map(
        exportsOf(reactEntry)
            .map((symbol) => [symbol.name, resolve(symbol)] as const)
            .filter(([, symbol]) => isFromCore(symbol)),
    );
    const coreExports = new Map(exportsOf(coreEntry).map((symbol) => [symbol.name, resolve(symbol)]));
    return { exported, used: [...used].sort(), coreExports };
};

describe('the types of core that the react package exports', () => {
    it('are the ones that the props of the components are made of, and the same types as in core', () => {
        const { exported, used, coreExports } = analyze();

        expect([...exported.keys()].sort()).toEqual(used);
        for (const [name, symbol] of exported) expect(symbol, name).toBe(coreExports.get(name));
    });

    it('are found to be incomplete when core adds a type to the props', () => {
        const { exported, used } = analyze({
            [`${coreSource}bar-options.ts`]: (source) =>
                source.replace("observationInterval?: ObservationInterval | 'year';", 'observationInterval?: AddedInterval;') +
                "type AddedInterval = ObservationInterval | 'year';\n",
        });

        expect(used).toContain('AddedInterval');
        expect(exported.has('AddedInterval')).toBe(false);
    });

    it('are found to be incomplete when props take a type of core through a type of the react package', () => {
        const { exported, used } = analyze({
            [`${reactSource}bar-chart.ts`]: (source) =>
                source.replace('export interface BarChartProps {', 'export interface BarChartProps extends SharedProps {') +
                "import type { LineChartOptions } from '@kurabe-charts/core';\n" +
                'interface SharedProps { readonly shared?: LineChartOptions | undefined }\n',
        });

        expect(used).toContain('LineChartOptions');
        expect(exported.has('LineChartOptions')).toBe(false);
    });

    it('add no value to the entry, so that the functions of core stay out of the react package', () => {
        expect(Object.keys(entry).sort()).toEqual(['BarChart', 'ComboChart', 'LineChart', 'Sparkline']);
    });
});
