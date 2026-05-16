import * as fs from 'fs';
import * as path from 'path';
import { McuType, ProgrammerType, MCU_OPENOCD_TARGET, PROGRAMMER_INFO } from './types';
import { appendLine } from './outputChannel';

/** 确保 OpenOCD 配置文件存在，不存在则自动生成 */
export function ensureOpenocdConfig(
    mcu: McuType,
    programmer: ProgrammerType,
    configDir: string
): string {
    const mcuLower = mcu.toLowerCase().replace('stm32', 'stm32');
    const filename = `${mcuLower}_${programmer}link.cfg`;
    const filepath = path.join(configDir, filename);

    if (!fs.existsSync(filepath)) {
        const target = MCU_OPENOCD_TARGET[mcu];
        const iface = PROGRAMMER_INFO[programmer].iface;
        const content = [
            `source [find interface/${iface}.cfg]`,
            `source [find target/${target}.cfg]`,
            `reset_config none`,
            '',
        ].join('\n');

        try {
            fs.mkdirSync(configDir, { recursive: true });
            fs.writeFileSync(filepath, content, 'utf-8');
            appendLine(`[INFO] 已生成配置文件: ${filepath}`);
        } catch (err) {
            appendLine(`[ERROR] 无法生成配置文件 ${filepath}: ${err}`);
        }
    }

    return filepath;
}

/** 确保 SWO 辅助 TCL 文件存在（Cortex-Debug 需要） */
export function ensureSwoHelperTcl(configDir: string): string {
    const helperPath = path.join(configDir, 'openocd-helpers.tcl');
    if (!fs.existsSync(helperPath)) {
        const content = [
            '# Cortex-Debug SWO 辅助函数（OpenOCD v0.12+）',
            'proc CDSWOConfigure { CDCPUFreqHz CDSWOFreqHz CDSWOOutput } {',
            '    tpiu config internal $CDSWOOutput uart off $CDCPUFreqHz $CDSWOFreqHz',
            '    itm port 0 on',
            '}',
            '',
        ].join('\n');
        try {
            fs.mkdirSync(configDir, { recursive: true });
            fs.writeFileSync(helperPath, content, 'utf-8');
            appendLine(`[INFO] 已生成 SWO 辅助文件: ${helperPath}`);
        } catch (err) {
            appendLine(`[ERROR] 无法生成 ${helperPath}: ${err}`);
        }
    }
    return helperPath;
}
