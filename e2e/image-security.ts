// Judges the result of `.harness/scripts/security --all image` for the Playwright image of the browser tests.
// The image is used only for tests and is not distributed, so the accepted HIGH vulnerabilities are listed in
// image-exceptions.json until a deadline. Everything else fails: a CRITICAL one, a HIGH one that is not listed,
// an expired list, a list for another image, and any result that cannot be read. See docs/SECURITY.md.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface ImageExceptions {
    /** The image that the list was made for, as in `PLAYWRIGHT_IMAGE`: the tag and the digest. */
    readonly image: string;
    /** The last day on which the list is valid, as a date in Japan time (UTC+9). The whole day is valid. */
    readonly validThroughJst: string;
    readonly high: readonly { readonly id: string; readonly package: string }[];
}

export interface ScannerResult {
    /** `null` when the scanner could not be started. */
    readonly exitCode: number | null;
    readonly stdout: string;
}

export interface Verdict {
    readonly ok: boolean;
    /** Reasons for the failure. */
    readonly problems: readonly string[];
    /** What to show to the reader without failing. */
    readonly notes: readonly string[];
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
type Severity = (typeof SEVERITIES)[number];

const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const isSeverity = (value: unknown): value is Severity => SEVERITIES.some((severity) => severity === value);

const jstDate = (now: Date): string => new Date(now.getTime() + JST_OFFSET_MS).toISOString().slice(0, 10);

/** Reads the list. It throws a `TypeError` that names the problem when the list is not in the expected form. */
export const parseExceptions = (value: unknown): ImageExceptions => {
    if (!isRecord(value)) throw new TypeError('The exception list must be an object.');
    const { image, validThroughJst, high } = value;
    if (typeof image !== 'string' || image === '') throw new TypeError('image must be a non-empty string.');
    if (typeof validThroughJst !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(validThroughJst)) {
        throw new TypeError('validThroughJst must be a date such as 2027-03-31.');
    }
    const parsed = new Date(`${validThroughJst}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== validThroughJst) {
        throw new TypeError('validThroughJst must be a date that exists.');
    }
    if (!Array.isArray(high)) throw new TypeError('high must be an array.');
    const seen = new Set<string>();
    const entries = (high as unknown[]).map((entry, index) => {
        if (!isRecord(entry) || typeof entry['id'] !== 'string' || typeof entry['package'] !== 'string') {
            throw new TypeError(`high[${String(index)}] must have a string id and a string package.`);
        }
        const [id, name] = [entry['id'], entry['package']];
        if (id === '' || name === '') throw new TypeError(`high[${String(index)}] must not be empty.`);
        const key = `${id} ${name}`;
        if (seen.has(key)) throw new TypeError(`high[${String(index)}] repeats ${id} of ${name}.`);
        seen.add(key);
        return { id, package: name };
    });
    return { image, validThroughJst, high: entries };
};

/** The key that identifies a vulnerability of a package. */
const keyOf = (id: string, name: string): string => `${id}\u0000${name}`;

export const evaluate = (result: ScannerResult, exceptions: ImageExceptions, image: string, now: Date): Verdict => {
    const problems: string[] = [];
    const notes: string[] = [];

    if (exceptions.image !== image) {
        problems.push('The exception list was made for another image. Review the list for the new image and update "image".');
    }
    if (jstDate(now) > exceptions.validThroughJst) {
        problems.push(
            `The exception list expired after ${exceptions.validThroughJst} (Japan time). Review it, and extend it only with the approval of an administrator.`,
        );
    }

    if (result.exitCode === null) {
        problems.push('The scanner could not be started.');
    } else if (result.exitCode !== 0 && result.exitCode !== 1) {
        problems.push(`The scanner could not check the image (exit code ${String(result.exitCode)}).`);
    }
    if (result.exitCode !== 0 && result.exitCode !== 1) return { ok: false, problems, notes };

    let report: unknown;
    try {
        report = JSON.parse(result.stdout);
    } catch {
        problems.push('The output of the scanner is not JSON.');
        return { ok: false, problems, notes };
    }
    if (!isRecord(report) || typeof report['status'] !== 'string' || typeof report['count'] !== 'number' || !Array.isArray(report['findings'])) {
        problems.push('The output of the scanner does not have status, count and findings.');
        return { ok: false, problems, notes };
    }
    const findings: unknown[] = report['findings'];
    if (report['count'] !== findings.length) {
        problems.push(`The scanner reported ${String(report['count'])} findings but listed ${String(findings.length)}. Run it with --all.`);
        return { ok: false, problems, notes };
    }
    if (result.exitCode === 0 && (report['status'] !== 'passed' || findings.length > 0)) {
        problems.push('The scanner exited with 0 but did not report a pass.');
        return { ok: false, problems, notes };
    }
    if (result.exitCode === 1 && (report['status'] !== 'findings' || findings.length === 0)) {
        problems.push('The scanner exited with 1 but did not report findings.');
        return { ok: false, problems, notes };
    }

    const counts: Record<Severity, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 };
    const listed = new Set(exceptions.high.map(({ id, package: name }) => keyOf(id, name)));
    const used = new Set<string>();
    const unlisted: string[] = [];
    const critical: string[] = [];
    let unreadable = 0;
    for (const finding of findings) {
        if (!isRecord(finding) || typeof finding['id'] !== 'string' || finding['id'] === '' || !isSeverity(finding['severity'])) {
            unreadable += 1;
            continue;
        }
        const { id, severity } = finding as { readonly id: string; readonly severity: Severity };
        counts[severity] += 1;
        const name = finding['package'];
        if (severity !== 'HIGH' && severity !== 'CRITICAL') continue;
        if (typeof name !== 'string' || name === '') {
            unreadable += 1;
            continue;
        }
        if (severity === 'CRITICAL') critical.push(`${id} of ${name}`);
        else if (listed.has(keyOf(id, name))) used.add(keyOf(id, name));
        else unlisted.push(`${id} of ${name}`);
    }

    if (unreadable > 0) {
        problems.push(`${String(unreadable)} findings have no readable id, package or severity, so they cannot be judged.`);
    }
    if (critical.length > 0) problems.push(`CRITICAL vulnerabilities: ${critical.join(', ')}.`);
    if (unlisted.length > 0) problems.push(`HIGH vulnerabilities that are not in the exception list: ${unlisted.join(', ')}.`);

    const unused = exceptions.high.filter(({ id, package: name }) => !used.has(keyOf(id, name)));
    notes.push(
        `HIGH accepted by the list: ${String(used.size)} of ${String(exceptions.high.length)} entries, valid through ${exceptions.validThroughJst} (Japan time).`,
        `MEDIUM: ${String(counts.MEDIUM)}, LOW: ${String(counts.LOW)} (recorded and not judged).`,
    );
    if (unused.length > 0) {
        notes.push(`Entries that are no longer detected, which can be removed: ${unused.map(({ id, package: name }) => `${id} of ${name}`).join(', ')}.`);
    }
    return { ok: problems.length === 0, problems, notes };
};

const run = (root: string): number => {
    const image = readFileSync(join(root, 'e2e/PLAYWRIGHT_IMAGE'), 'utf8').trim();
    let verdict: Verdict;
    try {
        const exceptions = parseExceptions(JSON.parse(readFileSync(join(root, 'e2e/image-exceptions.json'), 'utf8')));
        const scan = spawnSync(join(root, '.harness/scripts/security'), ['--all', 'image', image], {
            cwd: root,
            encoding: 'utf8',
            maxBuffer: 256 * 1024 * 1024,
        });
        verdict = evaluate({ exitCode: scan.error ? null : scan.status, stdout: scan.stdout }, exceptions, image, new Date());
    } catch (error) {
        verdict = { ok: false, problems: [error instanceof Error ? error.message : 'The exception list could not be read.'], notes: [] };
    }
    console.log(`Image: ${image}`);
    for (const note of verdict.notes) console.log(note);
    for (const problem of verdict.problems) console.error(`NG: ${problem}`);
    console.log(verdict.ok ? 'The image passed.' : 'The image failed.');
    return verdict.ok ? 0 : 1;
};

if (import.meta.main) process.exitCode = run(join(import.meta.dirname, '..'));
