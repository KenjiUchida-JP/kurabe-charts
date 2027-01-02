/**
 * Writes a value grouped and signed as on the value axis: with every digit that it has, or rounded to a number of decimal places.
 * A value that is rounded to zero has no sign.
 */
export const formatValue = (value: number, fractionDigits?: number): string => {
    const size = Math.abs(value);
    const [integer = '', ...fraction] = String(size).split('.');
    const text =
        fractionDigits === undefined
            ? [integer.replace(/\B(?=(\d{3})+$)/g, ','), ...fraction].join('.')
            : size.toLocaleString('en', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits });
    return (value < 0 && /[1-9]/.test(text) ? '−' : '') + text;
};
