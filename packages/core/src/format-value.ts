/** Writes a value with every digit that it has, grouped and signed as on the value axis. */
export const formatValue = (value: number): string => {
    const [integer = '', ...fraction] = String(Math.abs(value)).split('.');
    return (value < 0 ? '−' : '') + [integer.replace(/\B(?=(\d{3})+$)/g, ','), ...fraction].join('.');
};
