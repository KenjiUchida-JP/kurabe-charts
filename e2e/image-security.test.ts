import { describe, expect, it } from 'vitest';
import { evaluate, parseExceptions, type ImageExceptions, type ScannerResult } from './image-security.ts';

const IMAGE = 'registry.example/test:v1@sha256:aaaa';
const exceptions: ImageExceptions = {
    image: IMAGE,
    validThroughJst: '2027-03-31',
    high: [
        { id: 'CVE-1', package: 'tar' },
        { id: 'CVE-2', package: 'tar' },
        { id: 'CVE-3', package: 'gst' },
    ],
};
const BEFORE_DEADLINE = new Date('2027-03-15T00:00:00Z');

type Finding = { readonly id?: unknown; readonly severity?: unknown; readonly package?: unknown; readonly fixed?: string | null };
const found = (...findings: Finding[]): ScannerResult => ({
    exitCode: 1,
    stdout: JSON.stringify({ status: 'findings', count: findings.length, findings }),
});
const high = (id: string, name: string): Finding => ({ id, severity: 'HIGH', package: name, fixed: null });
const accepted = [high('CVE-1', 'tar'), high('CVE-2', 'tar'), high('CVE-3', 'gst')];
const medium: Finding = { id: 'CVE-9', severity: 'MEDIUM', package: 'curl', fixed: '1.2' };
const low: Finding = { id: 'CVE-8', severity: 'LOW', package: 'curl', fixed: null };

const verdictOf = (result: ScannerResult, now = BEFORE_DEADLINE, list = exceptions, image = IMAGE) =>
    evaluate(result, list, image, now);

describe('evaluate', () => {
    it('passes when every HIGH is listed, and only counts MEDIUM and LOW', () => {
        const verdict = verdictOf(found(...accepted, medium, medium, low));

        expect(verdict.ok).toBe(true);
        expect(verdict.problems).toEqual([]);
        expect(verdict.notes.join('\n')).toContain('MEDIUM: 2, LOW: 1');
        expect(verdict.notes.join('\n')).toContain('3 of 3 entries');
    });

    it('passes when the image has no finding at all, and shows the entries that are no longer used', () => {
        const verdict = verdictOf({ exitCode: 0, stdout: JSON.stringify({ status: 'passed', count: 0, findings: [] }) });

        expect(verdict.ok).toBe(true);
        expect(verdict.notes.join('\n')).toContain('CVE-1 of tar, CVE-2 of tar, CVE-3 of gst');
    });

    it('shows an unused entry without failing', () => {
        const verdict = verdictOf(found(high('CVE-1', 'tar'), high('CVE-3', 'gst'), medium));

        expect(verdict.ok).toBe(true);
        expect(verdict.notes.join('\n')).toContain('can be removed: CVE-2 of tar.');
    });

    describe('failures', () => {
        it('fails on a CRITICAL vulnerability, even if its id is listed', () => {
            const verdict = verdictOf(found(...accepted, { id: 'CVE-1', severity: 'CRITICAL', package: 'tar' }));

            expect(verdict.ok).toBe(false);
            expect(verdict.problems.join('\n')).toContain('CRITICAL vulnerabilities: CVE-1 of tar');
        });

        it('fails on a HIGH vulnerability that is not listed', () => {
            const verdict = verdictOf(found(...accepted, high('CVE-4', 'tar')));

            expect(verdict.ok).toBe(false);
            expect(verdict.problems.join('\n')).toContain('CVE-4 of tar');
        });

        it('matches the id and the package together', () => {
            expect(verdictOf(found(high('CVE-1', 'gst'))).ok).toBe(false);
            expect(verdictOf(found(high('CVE-3', 'tar'))).ok).toBe(false);
            expect(verdictOf(found(high('CVE-1', 'tar'))).ok).toBe(true);
        });

        it.each([
            ['an unknown severity', { id: 'CVE-5', severity: 'UNKNOWN', package: 'x' }],
            ['a missing severity', { id: 'CVE-5', package: 'x' }],
            ['a lower-case severity', { id: 'CVE-5', severity: 'high', package: 'tar' }],
            ['a missing id', { severity: 'MEDIUM', package: 'x' }],
            ['a HIGH without a package', { id: 'CVE-1', severity: 'HIGH', package: null }],
        ])('fails on %s', (_, finding) => {
            const verdict = verdictOf(found(...accepted, finding));

            expect(verdict.ok).toBe(false);
            expect(verdict.problems.join('\n')).toContain('cannot be judged');
        });

        it.each([2, 3, 127, null])('fails when the scanner exits with %s', (exitCode) => {
            const verdict = verdictOf({ exitCode, stdout: JSON.stringify({ status: 'unknown', reason: 'missing_tool_or_file' }) });

            expect(verdict.ok).toBe(false);
        });

        it('does not treat an exit code of 2 as a pass even if the output looks like one', () => {
            const verdict = verdictOf({ exitCode: 2, stdout: JSON.stringify({ status: 'passed', count: 0, findings: [] }) });

            expect(verdict.ok).toBe(false);
        });

        it.each([
            ['output that is not JSON', { exitCode: 1, stdout: 'Traceback' }],
            ['empty output', { exitCode: 1, stdout: '' }],
            ['an array', { exitCode: 1, stdout: '[]' }],
            ['a missing count', { exitCode: 1, stdout: JSON.stringify({ status: 'findings', findings: [high('CVE-1', 'tar')] }) }],
            ['a count that differs from the list', { exitCode: 1, stdout: JSON.stringify({ status: 'findings', count: 11, findings: [high('CVE-1', 'tar')] }) }],
            ['exit code 1 with a pass', { exitCode: 1, stdout: JSON.stringify({ status: 'passed', count: 0, findings: [] }) }],
            ['exit code 1 without findings', { exitCode: 1, stdout: JSON.stringify({ status: 'findings', count: 0, findings: [] }) }],
            ['exit code 0 with findings', { exitCode: 0, stdout: JSON.stringify({ status: 'findings', count: 1, findings: [medium] }) }],
            ['exit code 0 with another status', { exitCode: 0, stdout: JSON.stringify({ status: 'unknown', count: 0, findings: [] }) }],
        ] as const)('fails on %s', (_, result) => {
            expect(verdictOf(result).ok).toBe(false);
        });

        it('fails when the list was made for another image', () => {
            const verdict = verdictOf(found(...accepted), BEFORE_DEADLINE, exceptions, 'registry.example/test:v2@sha256:bbbb');

            expect(verdict.ok).toBe(false);
            expect(verdict.problems.join('\n')).toContain('another image');
        });
    });

    describe('the deadline, in Japan time', () => {
        // 2027-03-31T14:59:59Z is the last second of 2027-03-31 in Japan.
        it.each([
            ['the day before', '2027-03-30T00:00:00Z', true],
            ['the beginning of the last day', '2027-03-30T15:00:00Z', true],
            ['the end of the last day', '2027-03-31T14:59:59Z', true],
            ['the beginning of the day after', '2027-03-31T15:00:00Z', false],
            ['the day after', '2027-04-01T12:00:00Z', false],
        ])('%s', (_, time, valid) => {
            const verdict = verdictOf(found(...accepted), new Date(time));

            expect(verdict.ok).toBe(valid);
            if (!valid) expect(verdict.problems.join('\n')).toContain('expired after 2027-03-31 (Japan time)');
        });

        it('fails after the deadline even when the image has no finding', () => {
            const clean = { exitCode: 0, stdout: JSON.stringify({ status: 'passed', count: 0, findings: [] }) };

            expect(verdictOf(clean, new Date('2027-04-01T00:00:00Z')).ok).toBe(false);
        });
    });
});

describe('parseExceptions', () => {
    const valid = { image: IMAGE, validThroughJst: '2027-03-31', high: [{ id: 'CVE-1', package: 'tar' }] };

    it('reads a list', () => {
        expect(parseExceptions(valid)).toEqual(valid);
    });

    it.each([
        ['not an object', 'x'],
        ['an array', []],
        ['a missing image', { ...valid, image: undefined }],
        ['an empty image', { ...valid, image: '' }],
        ['a date in another form', { ...valid, validThroughJst: '2027/03/31' }],
        ['a date that does not exist', { ...valid, validThroughJst: '2027-02-30' }],
        ['a missing date', { ...valid, validThroughJst: undefined }],
        ['high that is not an array', { ...valid, high: 'tar' }],
        ['an entry without a package', { ...valid, high: [{ id: 'CVE-1' }] }],
        ['an entry with an empty id', { ...valid, high: [{ id: '', package: 'tar' }] }],
        ['a repeated entry', { ...valid, high: [valid.high[0], valid.high[0]] }],
    ])('rejects %s', (_, value) => {
        expect(() => parseExceptions(value)).toThrow(TypeError);
    });
});
