import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const folder = fileURLToPath(new URL('../.github/workflows/', import.meta.url));

// No workflow can publish: the packages are published by hand. Before a workflow gets the right to publish, decide how pull requests are
// kept away from it, and change docs/SECURITY.md, docs/RELEASE.md and this test together.
describe.each(readdirSync(folder))('the workflow %s', (name) => {
    const text = readFileSync(`${folder}${name}`, 'utf8');
    const code = text.replace(/^\s*#.*$/gm, '');

    it('starts with read access only, and no job raises it', () => {
        expect(code).toMatch(/^permissions:\n {4}contents: read\n(?! )/m);
        expect(code.match(/\bpermissions\s*:/g)).toHaveLength(1);
        expect(code).not.toMatch(/:\s*write\b|write-all|id-token/);
    });

    it('does not run with the rights of the repository for a pull request from outside', () => {
        expect(code).not.toMatch(/pull_request_target|workflow_run|issue_comment/);
    });

    it('uses no secret', () => {
        expect(code).not.toMatch(/\bsecrets\s*[.[:]|NODE_AUTH_TOKEN|NPM_TOKEN/);
    });

    it('does not publish', () => {
        expect(code).not.toMatch(/\b(?:npm|pnpm|yarn)\b.*\b(?:publish|stage)\b/);
    });
});
