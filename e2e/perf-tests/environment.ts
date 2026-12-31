import { readFileSync } from 'node:fs';
import { loadavg, release, type } from 'node:os';

const read = (path: string): string | undefined => {
    try {
        return readFileSync(path, 'utf8').trim();
    } catch {
        return undefined;
    }
};

const kibibytes = (text: string | undefined, key: string): number | undefined => {
    const match = new RegExp(`^${key}:\\s+(\\d+) kB`, 'm').exec(text ?? '');
    return match ? Number(match[1]) * 1024 : undefined;
};

/**
 * The machine as the browser sees it. It records only what changes a measurement: the processor, the memory, the limits of
 * the container and the load. It records no host name, user name or path.
 */
export const machineDescription = () => {
    const cpuInfo = read('/proc/cpuinfo') ?? '';
    const [quota, period] = (read('/sys/fs/cgroup/cpu.max') ?? '').split(' ');
    const memoryLimit = read('/sys/fs/cgroup/memory.max');
    return {
        cpuModel: /^model name\s*:\s*(.+)$/m.exec(cpuInfo)?.[1]?.replace(/\s+/g, ' ') ?? null,
        logicalCores: (cpuInfo.match(/^processor\s*:/gm) ?? []).length,
        containerCpuLimit: quota && period && quota !== 'max' ? Number(quota) / Number(period) : null,
        memoryBytes: kibibytes(read('/proc/meminfo'), 'MemTotal') ?? null,
        containerMemoryLimitBytes: memoryLimit && memoryLimit !== 'max' ? Number(memoryLimit) : null,
        cpuGovernor: read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor') ?? null,
        os: `${type()} ${release()}`,
        loadAverageBefore: loadavg().map((value) => Math.round(value * 100) / 100),
    };
};
