import * as vscode from 'vscode';

/** 芯片型号 */
export type McuType =
    | 'STM32F0' | 'STM32F1' | 'STM32F2' | 'STM32F3' | 'STM32F4' | 'STM32F7'
    | 'STM32G0' | 'STM32G4'
    | 'STM32H7'
    | 'STM32L0' | 'STM32L1' | 'STM32L4' | 'STM32L5'
    | 'STM32U5';

/** 编程器类型 */
export type ProgrammerType = 'dap' | 'stlink' | 'jlink';

/** 构建类型 */
export type BuildType = 'Debug' | 'Release';

/** MCU 对应的 OpenOCD 目标名 */
export const MCU_OPENOCD_TARGET: Record<McuType, string> = {
    STM32F0: 'stm32f0x',
    STM32F1: 'stm32f1x',
    STM32F2: 'stm32f2x',
    STM32F3: 'stm32f3x',
    STM32F4: 'stm32f4x',
    STM32F7: 'stm32f7x',
    STM32G0: 'stm32g0x',
    STM32G4: 'stm32g4x',
    STM32H7: 'stm32h7x',
    STM32L0: 'stm32l0',
    STM32L1: 'stm32l1',
    STM32L4: 'stm32l4x',
    STM32L5: 'stm32l5x',
    STM32U5: 'stm32u5x',
};

/** 所有支持的 MCU 列表 */
export const ALL_MCU: McuType[] = [
    'STM32F0', 'STM32F1', 'STM32F2', 'STM32F3', 'STM32F4', 'STM32F7',
    'STM32G0', 'STM32G4',
    'STM32H7',
    'STM32L0', 'STM32L1', 'STM32L4', 'STM32L5',
    'STM32U5',
];

/** 编程器对应的 OpenOCD 接口名和显示标签 */
export const PROGRAMMER_INFO: Record<ProgrammerType, { iface: string; label: string; desc: string }> = {
    dap:    { iface: 'cmsis-dap',   label: 'DAP',       desc: 'CMSIS-DAP (DAPLink / WCH-Link 等)' },
    stlink: { iface: 'stlink',      label: 'ST-Link',   desc: 'ST-Link/v2 / v2-1' },
    jlink:  { iface: 'jlink',       label: 'J-Link',    desc: 'SEGGER J-Link' },
};

/** 工具链完整配置（从两个根目录自动推导子路径） */
export interface ToolchainConfig {
    openocdExe: string;
    openocdScripts: string;
    openocdConfigDir: string;   // 生成 cfg 文件的位置
    cmakeExe: string;
    armToolchainBin: string;
    configured: boolean;        // 根路径是否已设置
}

/** 检查路径是否有效 */
function dirExists(p: string): boolean {
    try { return require('fs').existsSync(p); } catch { return false; }
}

/** 工程配置（存入 workspaceState） */
export interface ProjectConfig {
    mcu: McuType;
    programmer: ProgrammerType;
    elfPath: string;        // 相对于工作区根目录，如 "build2/MC_stm32code.elf"
    buildDir: string;       // 相对于工作区根目录，如 "build2"
    projectName: string;    // 工程名
    configured: boolean;    // 是否已完成首次设置
}

/** 默认工程配置 */
export function defaultProjectConfig(): ProjectConfig {
    return {
        mcu: 'STM32F1',
        programmer: 'dap',
        elfPath: '',
        buildDir: 'build',
        projectName: '',
        configured: false,
    };
}

/** 从 VS Code 设置读取工具链配置，子路径自动推导 */
export function loadToolchainConfig(): ToolchainConfig {
    const cfg = vscode.workspace.getConfiguration('stm32-oneclick');
    const ocdRoot = cfg.get<string>('openocd.root') || '';
    const cltRoot = cfg.get<string>('stm32cubeclet.root') || '';
    const configured = dirExists(ocdRoot) && dirExists(cltRoot);
    return {
        openocdExe:      ocdRoot ? `${ocdRoot}/bin/openocd.exe` : '',
        openocdScripts:  ocdRoot ? `${ocdRoot}/share/openocd/scripts` : '',
        openocdConfigDir: ocdRoot ? `${ocdRoot}/share/openocd/scripts/board` : '',
        cmakeExe:        cltRoot ? `${cltRoot}/CMake/bin/cmake.exe` : '',
        armToolchainBin: cltRoot ? `${cltRoot}/GNU-tools-for-STM32/bin` : '',
        configured,
    };
}
