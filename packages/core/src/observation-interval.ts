/** Counts calendar months in UTC, so that adjacent months differ by one whatever the time zone of the runtime. */
export const monthNumber = (time: Date): number => time.getUTCFullYear() * 12 + time.getUTCMonth();

/** Numbers the calendar months or years in UTC, so that adjacent ones differ by one. */
export const periodNumber = (time: Date, interval: 'month' | 'year'): number =>
    interval === 'month' ? monthNumber(time) : time.getUTCFullYear();
