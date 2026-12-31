import ts from 'typescript';

/** Tells whether `'use client'` is one of the directives at the top of the module, where bundlers look for it. */
export const hasClientDirective = (code: string): boolean => {
    const file = ts.createSourceFile('module.js', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
    for (const statement of file.statements) {
        if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) return false;
        if (statement.expression.text === 'use client') return true;
    }
    return false;
};
