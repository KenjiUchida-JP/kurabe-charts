import { describe, expect, it } from 'vitest';
import { formatValue } from './format-value.js';

describe('the text of a value', () => {
    it.each([
        [0.1 + 0.2, '0.30000000000000004'],
        [-1234567.125, '−1,234,567.125'],
        [1e21, '1e+21'],
    ])('has all digits of %d without a format', (value, text) => {
        expect(formatValue(value)).toBe(text);
    });

    it.each([
        [1234.5, 2, '1,234.50'],
        [1234, 1, '1,234.0'],
        [-1234.56, 1, '−1,234.6'],
        [0.1 + 0.2, 2, '0.30'],
        // 2 進数では 1.005 より少し小さいが、読む人が見る 10 進数のとおりに四捨五入する。
        [1.005, 2, '1.01'],
        [2.5, 0, '3'],
        [-2.5, 0, '−3'],
        [999.96, 1, '1,000.0'],
        [1e21, 1, '1,000,000,000,000,000,000,000.0'],
    ])('rounds %d to %i decimal places', (value, digits, text) => {
        expect(formatValue(value, digits)).toBe(text);
    });

    it('has no sign when a negative value is rounded to zero', () => {
        expect([formatValue(-0.004, 2), formatValue(-0.005, 2), formatValue(-0, 2)]).toEqual(['0.00', '−0.01', '0.00']);
    });
});
