// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSparkline, type LinePoint, type SparklineOptions } from './index.js';

const monthly = (values: readonly (number | null)[]): LinePoint[] =>
    values.map((value, month) => ({ time: new Date(Date.UTC(2024, month, 1)), value }));

const options = (values: readonly (number | null)[], overrides: Partial<SparklineOptions> = {}): SparklineOptions => ({
    name: 'Sales',
    unit: 'million yen',
    data: monthly(values),
    width: 106,
    ...overrides,
});

class FakeResizeObserver {
    static instances: FakeResizeObserver[] = [];
    observed: Element[] = [];
    disconnected = false;
    constructor(readonly callback: (entries: { contentRect: { width: number } }[]) => void) {
        FakeResizeObserver.instances.push(this);
    }
    observe(target: Element) {
        this.disconnected = false;
        this.observed.push(target);
    }
    disconnect() {
        this.disconnected = true;
    }
    resize(width: number) {
        if (!this.disconnected) this.callback([{ contentRect: { width } }]);
    }
}

describe('createSparkline', () => {
    let container: HTMLElement;
    const view = () => document.defaultView as unknown as Record<string, unknown>;
    let originalObserver: unknown;

    beforeEach(() => {
        originalObserver = view().ResizeObserver;
        view().ResizeObserver = FakeResizeObserver;
        FakeResizeObserver.instances = [];
        container = document.createElement('div');
        container.innerHTML = '<p>existing</p>';
        document.body.append(container);
    });

    afterEach(() => {
        container.remove();
        view().ResizeObserver = originalObserver;
    });

    const root = () => container.querySelector<HTMLElement>('[data-kurabe-sparkline]') as HTMLElement;
    const svg = () => root().querySelector('svg') as SVGSVGElement;
    const path = () => svg().querySelector('[data-line]')?.getAttribute('d') ?? '';
    const points = () =>
        [...path().matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map(([, x, y]) => ({ x: Number(x), y: Number(y) }));
    const stretches = () => path().split('M').filter(Boolean).length;
    const dots = () =>
        [...svg().querySelectorAll('circle')].map((dot) => ({ x: Number(dot.getAttribute('cx')), y: Number(dot.getAttribute('cy')) }));
    const cutMarks = () => svg().querySelector('[data-cut-marks]');
    const latest = () => root().querySelector('[data-latest]')?.textContent;
    const label = () => root().getAttribute('aria-label');

    it('draws a line without axes or names, and writes the latest value with its unit', () => {
        createSparkline(container, options([1200, 1260, 1410]));

        expect(container.firstElementChild?.textContent).toBe('existing');
        expect(stretches()).toBe(1);
        expect(points()).toHaveLength(3);
        expect(latest()).toBe('1,410 million yen');
        expect(svg().querySelectorAll('text, line')).toHaveLength(0);
        expect(root().textContent).not.toContain('Sales');
    });

    it('writes the unit in a smaller font than the number', () => {
        createSparkline(container, options([1, 2]));

        const unit = [...root().querySelectorAll<HTMLElement>('[data-latest] span')].find(({ textContent }) => textContent === 'million yen');
        expect(unit?.style.fontSize).toMatch(/^0\.\d+em$/);
        const number = [...root().querySelectorAll<HTMLElement>('[data-latest] span')].find(({ textContent }) => textContent === '2');
        expect(number?.style.fontSize).toBe('');
    });

    it('can leave out the unit on the screen, and still names it for assistive technology', () => {
        createSparkline(container, options([1, 2], { showUnit: false }));

        expect(latest()).toBe('2');
        expect(label()).toBe('Sales (million yen): latest 2, 2024-02-01');
    });

    it('writes negative and large values as the tooltip does', () => {
        createSparkline(container, options([1, -1234567.5], { unit: '%' }));

        expect(latest()).toBe('−1,234,567.5 %');
    });

    it('places the oldest value at the left end, the newest at the right end, and higher values higher', () => {
        createSparkline(container, options([10, 30, 20]));

        const [first, second, third] = points();
        expect(first?.x).toBe(3);
        expect(third?.x).toBe(103);
        expect(first?.y).toBe(21);
        expect(second?.y).toBe(3);
        expect(third?.y).toBe(12);
    });

    it('cuts the line at a missing value', () => {
        createSparkline(container, options([1, 2, null, 3, 4]));

        expect(stretches()).toBe(2);
    });

    it('cuts the line at a month without a row when observations are monthly', () => {
        const data = monthly([1, 2, 3, 4, 5]).filter((_, month) => month !== 2);

        const chart = createSparkline(container, options([], { data, observationInterval: 'month' }));
        expect(stretches()).toBe(2);

        chart.update(options([], { data }));
        expect(stretches()).toBe(1);
    });

    it('cuts the line before the times of breakBefore', () => {
        createSparkline(container, options([1, 2, 3, 4], { breakBefore: [new Date('2024-03-01')] }));

        expect(stretches()).toBe(2);
    });

    it('shows a value with no neighbour on either side as a dot', () => {
        createSparkline(container, options([1, 2, null, 3, null, 4, 5]));

        expect(stretches()).toBe(2);
        expect(dots()).toHaveLength(1);
        expect(dots()[0]?.x).toBe(53);
    });

    it('marks a cut that is too narrow to see, and no other cut', () => {
        const values = [5, 5, 5, null, 5, 5, 5];
        const chart = createSparkline(container, options(values, { width: 400 }));
        expect(cutMarks()).toBeNull();

        chart.update(options(values, { width: 24 }));
        expect(cutMarks()?.getAttribute('d')).toMatch(/^M/);
        expect(cutMarks()?.getAttribute('stroke')).toBe('currentColor');
    });

    it('keeps the marks of cuts inside the drawing, also for values at the top and the bottom', () => {
        createSparkline(container, options([10, 10, null, 10, 0, null, 0], { width: 24 }));

        const ys = [...(cutMarks()?.getAttribute('d') ?? '').matchAll(/M[\d.]+,(-?[\d.]+)l[\d.-]+,(-?[\d.]+)/g)].flatMap(
            ([, y, dy]) => [Number(y), Number(y) + Number(dy)],
        );
        expect(ys.length).toBeGreaterThan(0);
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
        expect(Math.max(...ys)).toBeLessThanOrEqual(24);
    });

    it('draws the dots over the marks of cuts', () => {
        createSparkline(container, options([5, null, 5, null, 5, null, 5], { width: 24 }));

        const names = [...svg().children].map((child) => (child.hasAttribute('data-cut-marks') ? 'marks' : child.tagName));
        expect(names.indexOf('marks')).toBeLessThan(names.indexOf('circle'));
    });

    it('says that the latest value is missing instead of showing an earlier one', () => {
        createSparkline(container, options([1200, 1260, null]));

        expect(latest()).toBe('missing');
        expect(label()).toBe('Sales (million yen): latest value missing, 2024-03-01');
        // 欠損した最後の期間は、線の右に空ける。横の位置は時刻に比例し、1 月は 60 日のうちの 31 日である。
        expect(points().at(-1)?.x).toBeCloseTo(3 + (100 * 31) / 60, 2);
    });

    it.each([
        ['empty data', [] as (number | null)[]],
        ['data whose values are all missing', [null, null, null]],
    ])('says that there is no value for %s', (_, values) => {
        createSparkline(container, options(values));

        expect(latest()).toBe('no data');
        expect(label()).toBe('Sales (million yen): no data');
        expect(svg().children).toHaveLength(0);
    });

    it.each([[5], [0], [-3], [1e15]])('draws a level line through the middle when every value is %d', (value) => {
        createSparkline(container, options([value, value, value]));

        expect(points().map(({ y }) => y)).toEqual([12, 12, 12]);
    });

    it('draws a single value as a dot in the middle', () => {
        createSparkline(container, options([7]));

        expect(dots()).toEqual([{ x: 53, y: 12 }]);
        expect(latest()).toBe('7 million yen');
    });

    it('is an image that names the line, its unit, its latest value and the time of that value', () => {
        createSparkline(container, options([1, 2], { name: '<b>North</b>' }));

        expect(root().getAttribute('role')).toBe('img');
        expect(label()).toBe('<b>North</b> (million yen): latest 2, 2024-02-01');
        expect(container.querySelector('b')).toBeNull();
        expect(svg().getAttribute('aria-hidden')).toBe('true');
    });

    it('cannot be focused', () => {
        createSparkline(container, options([1, 2]));

        expect(container.querySelector('[tabindex]')).toBeNull();
        expect(container.querySelector('[data-kurabe-tooltip]')).toBeNull();
    });

    it('draws the line in its own color, or in a color of the application', () => {
        const chart = createSparkline(container, options([1, 2, null, 3]));
        const line = () => svg().querySelector('[data-line]');
        expect(line()?.getAttribute('color')).toBe('#3987e5');
        expect(line()?.getAttribute('stroke')).toBe('currentColor');

        chart.update(options([1, 2, null, 3], { color: '#008080' }));
        expect(line()?.getAttribute('color')).toBe('#008080');
        expect(svg().querySelector('circle')?.getAttribute('color')).toBe('#008080');
    });

    it('takes the height, and uses 24 pixels without one', () => {
        const chart = createSparkline(container, options([1, 2]));
        expect(svg().getAttribute('height')).toBe('24');

        chart.update(options([1, 2], { height: 40 }));
        expect(svg().getAttribute('height')).toBe('40');
        expect(points()[1]?.y).toBe(3);
        expect(points()[0]?.y).toBe(37);
    });

    describe('width', () => {
        const box = () => svg().parentElement as HTMLElement;

        it('draws a fixed width without watching the container', () => {
            createSparkline(container, options([1, 2]));

            expect(svg().getAttribute('width')).toBe('106');
            expect(box().style.width).toBe('106px');
            expect(FakeResizeObserver.instances.flatMap(({ observed }) => observed)).toEqual([]);
        });

        it('draws 96 pixels at first, then the width of the room for the line', () => {
            createSparkline(container, { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) });
            expect(svg().getAttribute('width')).toBe('96');
            const [observer] = FakeResizeObserver.instances;
            expect(observer?.observed).toEqual([box()]);

            observer?.resize(60.5);
            expect(svg().getAttribute('width')).toBe('60.5');
            expect(points().at(-1)?.x).toBe(57.5);
        });

        it('keeps the drawing when the width does not change, and while the chart is hidden', () => {
            createSparkline(container, { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) });
            const drawn = svg().firstElementChild;

            FakeResizeObserver.instances[0]?.resize(96);
            FakeResizeObserver.instances[0]?.resize(0);

            expect(svg().firstElementChild).toBe(drawn);
        });

        it('keeps the line and the latest value of the same rows when the application changes its array', () => {
            const data = monthly([1, 2]);
            createSparkline(container, { name: 'Sales', unit: 'million yen', data });
            data.push(...monthly([0, 0, 9]).slice(2));

            FakeResizeObserver.instances[0]?.resize(60);

            expect(points()).toHaveLength(2);
            expect(latest()).toBe('2 million yen');
        });

        it('draws the rows and the cuts as they were given, even if the application changes them afterwards', () => {
            const data = monthly([1, 2, 3]);
            const breakBefore: Date[] = [];
            createSparkline(container, { name: 'Sales', unit: 'million yen', data, breakBefore });
            Object.assign(data[2] as LinePoint, { value: -100 });
            breakBefore.push(new Date('2024-02-01'));

            FakeResizeObserver.instances[0]?.resize(60);

            expect(stretches()).toBe(1);
            expect(points().map(({ y }) => y)).toEqual([21, 12, 3]);
            expect(latest()).toBe('3 million yen');
        });

        it('keeps the measured width across updates', () => {
            const chart = createSparkline(container, { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) });
            FakeResizeObserver.instances[0]?.resize(70);

            chart.update({ name: 'Sales', unit: 'million yen', data: monthly([3, 4]) });

            expect(svg().getAttribute('width')).toBe('70');
            expect(latest()).toBe('4 million yen');
        });

        it('stops following when a width is set, and follows again without one', () => {
            const following = { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) };
            const chart = createSparkline(container, following);

            chart.update({ ...following, width: 200 });
            FakeResizeObserver.instances[0]?.resize(50);
            expect(svg().getAttribute('width')).toBe('200');

            chart.update(following);
            expect(svg().getAttribute('width')).toBe('96');
            expect(box().style.width).toBe('');
            FakeResizeObserver.instances[0]?.resize(50);
            expect(svg().getAttribute('width')).toBe('50');
        });

        it('draws 96 pixels where the browser cannot watch sizes', () => {
            view().ResizeObserver = undefined;

            createSparkline(container, { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) });

            expect(svg().getAttribute('width')).toBe('96');
        });
    });

    it('reads options that an object provides through getters', () => {
        class Row implements SparklineOptions {
            get name() {
                return 'Sales';
            }
            get unit() {
                return '%';
            }
            get data() {
                return monthly([1, 2]);
            }
            get width() {
                return 200;
            }
        }

        createSparkline(container, new Row());

        expect(label()).toBe('Sales (%): latest 2, 2024-02-01');
        expect(svg().getAttribute('width')).toBe('200');
    });

    describe('update and destroy', () => {
        it('keeps the drawing when the new options are invalid', () => {
            const chart = createSparkline(container, options([1, 2]));

            expect(() => {
                chart.update(options([1, Number.NaN]));
            }).toThrow(TypeError);
            expect(latest()).toBe('2 million yen');
        });

        it('removes what it added and stops watching, once', () => {
            const chart = createSparkline(container, { name: 'Sales', unit: 'million yen', data: monthly([1, 2]) });

            chart.destroy();
            chart.destroy();

            expect(container.innerHTML).toBe('<p>existing</p>');
            expect(FakeResizeObserver.instances[0]?.disconnected).toBe(true);
            expect(() => {
                chart.update(options([1]));
            }).toThrow('This chart was destroyed. Create a new chart instead of updating it.');
        });
    });

    describe('invalid values', () => {
        const valid = options([1, 2]);

        it.each([
            ['options', null, /^options must be an object, but received null\. /],
            ['name', { ...valid, name: '' }, /^name must be a non-empty string, but received an empty string\. /],
            ['unit', { ...valid, unit: 3 }, /^unit must be a non-empty string, but received a number\. /],
            ['data', { ...valid, data: {} }, /^data must be an array, but received an object\. /],
            ['a value', options([1, Number.NaN]), /^data\[1\]\.value must be a finite number or null, but received NaN\. /],
            ['the order', { ...valid, data: monthly([1, 2]).reverse() }, /^data\[1\]\.time must be later than /],
            ['breakBefore', { ...valid, breakBefore: '2024-01-01' }, /^breakBefore must be an array, but received a string\. /],
            ['a break', { ...valid, breakBefore: [1] }, /^breakBefore\[0\] must be a valid Date, but received a number\. /],
            ['the interval', { ...valid, observationInterval: 'year' }, /^observationInterval must be "month", but received a string\. /],
            ['the color', { ...valid, color: 5 }, /^color must be a non-empty string, but received a number\. /],
            ['showUnit', { ...valid, showUnit: 'no' }, /^showUnit must be a boolean, but received a string\. /],
            ['width', { ...valid, width: -1 }, /^width must be a positive finite number, but received a negative number\. /],
            ['height', { ...valid, height: '24' }, /^height must be a positive finite number, but received a string\. /],
            ['a narrow width', { ...valid, width: 10 }, /^width must be 24 or more to draw the line, but received a smaller number\. /],
            ['a low height', { ...valid, height: 8 }, /^height must be 12 or more to draw the line, but received a smaller number\. /],
        ])('explains %s and draws nothing', (_, invalid, message) => {
            expect(() => createSparkline(container, invalid as unknown as SparklineOptions)).toThrow(message);
            expect(container.innerHTML).toBe('<p>existing</p>');
        });

        it('explains a missing container', () => {
            expect(() => createSparkline(null as unknown as Element, valid)).toThrow(
                /^container must be an Element, but received null\. /,
            );
        });
    });
});
