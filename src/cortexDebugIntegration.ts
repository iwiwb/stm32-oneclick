import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { ProjectConfig, ToolchainConfig } from './types';

const MANAGED_MARKER = '// [STM32 OneClick]';

/** 生成或更新 launch.json（保留用户手动添加的配置） */
export function syncLaunchJson(
    config: ProjectConfig,
    toolchain: ToolchainConfig
): void {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) return;

    const vscodeDir = path.join(workspaceRoot, '.vscode');
    const launchPath = path.join(vscodeDir, 'launch.json');

    // 读取已有配置
    let existing: any = { version: '0.2.0', configurations: [] };
    if (fs.existsSync(launchPath)) {
        try {
            existing = JSON.parse(fs.readFileSync(launchPath, 'utf-8'));
        } catch { /* 解析失败就重建 */ }
    }

    // 移除之前的托管配置
    const userConfigs = (existing.configurations || []).filter(
        (c: any) => !c.name?.startsWith('[STM32 OneClick]')
    );

    // 直接从文件系统检测，不依赖 workspaceState
    const actualBuildDir = detectBuildDir(workspaceRoot, config.buildDir);
    const actualElfPath = detectElfPath(workspaceRoot, actualBuildDir, config.elfPath);

    // 自动查找 SVD 文件（外设寄存器视图）
    const svdFilePath = findSvdFile(toolchain, config);
    const cpuFreq = getCpuFrequency(config.mcu);

    // 生成新配置
    const mcuLower = config.mcu.toLowerCase().replace('stm32', 'stm32');
    const baseConfig: any = {
        cwd: '${workspaceFolder}',
        executable: `\${workspaceFolder}/${actualElfPath}`,
        request: 'launch',
        type: 'cortex-debug',
        servertype: 'openocd',
        serverpath: toolchain.openocdExe,
        searchDir: [toolchain.openocdScripts],
        runToEntryPoint: 'main',
        preLaunchTask: 'STM32: 编译',
        armToolchainPath: toolchain.armToolchainBin,
        svdFile: svdFilePath,
        rtos: 'FreeRTOS',
    };

    // ST-Link SWO 实时变量监控
    const swoConfig: any = {
        enabled: true,
        cpuFrequency: cpuFreq,
        swoFrequency: 2000000,
        source: 'probe',
        decoders: [
            {
                type: 'console',
                label: 'ITM Port 0',
                port: 0,
                showOnStartup: true,
            },
        ],
    };

    const managedConfigs = [
        {
            name: `[STM32 OneClick] ${config.mcu} Debug (DAP)`,
            ...baseConfig,
            configFiles: [
                path.join(toolchain.openocdConfigDir, `${mcuLower}_daplink.cfg`).replace(/\\/g, '/'),
            ],
        },
        {
            name: `[STM32 OneClick] ${config.mcu} Debug (ST-Link)`,
            ...baseConfig,
            configFiles: [
                path.join(toolchain.openocdConfigDir, `openocd-helpers.tcl`).replace(/\\/g, '/'),
                path.join(toolchain.openocdConfigDir, `${mcuLower}_stlink.cfg`).replace(/\\/g, '/'),
            ],
            swoConfig,
        },
    ];

    existing.configurations = [...userConfigs, ...managedConfigs];

    try {
        fs.mkdirSync(vscodeDir, { recursive: true });
        fs.writeFileSync(launchPath, JSON.stringify(existing, null, 4) + '\n', 'utf-8');
    } catch { /* 忽略写入错误 */ }
}

/** 从文件系统直接检测构建目录（不依赖 workspaceState） */
function detectBuildDir(workspaceRoot: string, fallback: string): string {
    const candidates = ['build2', 'build/Debug', 'build/Release', 'build', 'Debug', 'Release'];
    for (const dir of candidates) {
        if (fs.existsSync(path.join(workspaceRoot, dir, 'CMakeCache.txt'))) {
            return dir;
        }
    }
    return fallback;
}

/** 从文件系统直接检测 ELF 路径 */
function detectElfPath(workspaceRoot: string, buildDir: string, fallback: string): string {
    // 基于检测到的构建目录查找 ELF
    const searchDirs = [buildDir, 'build2', 'build/Debug', 'build/Release', 'build', 'Debug', 'Release'];
    for (const dir of searchDirs) {
        const fullDir = path.join(workspaceRoot, dir);
        if (!fs.existsSync(fullDir)) continue;
        const entries = fs.readdirSync(fullDir);
        for (const entry of entries) {
            if (entry.endsWith('.elf')) {
                return `${dir}/${entry}`.replace(/\\/g, '/');
            }
        }
    }
    return fallback;
}

/** 生成或更新 tasks.json（保留用户手动添加的任务） */
export function syncTasksJson(
    config: ProjectConfig,
    toolchain: ToolchainConfig
): void {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) return;

    const vscodeDir = path.join(workspaceRoot, '.vscode');
    const tasksPath = path.join(vscodeDir, 'tasks.json');

    let existing: any = { version: '2.0.0', tasks: [] };
    if (fs.existsSync(tasksPath)) {
        try {
            existing = JSON.parse(fs.readFileSync(tasksPath, 'utf-8'));
        } catch { /* 解析失败就重建 */ }
    }

    // 移除之前的托管任务
    const userTasks = (existing.tasks || []).filter(
        (t: any) => t.label !== 'STM32: 编译'
    );

    // 直接从文件系统检测构建目录，不依赖可能过时的 workspaceState
    const actualBuildDir = detectBuildDir(workspaceRoot, config.buildDir);

    const managedTask = {
        label: 'STM32: 编译',
        type: 'shell',
        command: toolchain.cmakeExe,
        args: ['--build', actualBuildDir],
        options: { cwd: '${workspaceFolder}' },
        group: { kind: 'build', isDefault: true },
        problemMatcher: [],
        presentation: { reveal: 'always', focus: false },
        _comment: MANAGED_MARKER,
    };

    existing.tasks = [...userTasks, managedTask];

    try {
        fs.mkdirSync(vscodeDir, { recursive: true });
        fs.writeFileSync(tasksPath, JSON.stringify(existing, null, 4) + '\n', 'utf-8');
    } catch { /* 忽略写入错误 */ }
}

/** CPU 频率 (Hz) — 用于 SWV 配置 */
function getCpuFrequency(mcu: string): number {
    const freq: Record<string, number> = {
        'STM32F0': 48000000, 'STM32F1': 72000000, 'STM32F2': 120000000,
        'STM32F3': 72000000, 'STM32F4': 168000000, 'STM32F7': 216000000,
        'STM32G0': 64000000, 'STM32G4': 170000000, 'STM32H7': 480000000,
        'STM32L0': 32000000, 'STM32L1': 32000000, 'STM32L4': 80000000,
        'STM32L5': 110000000, 'STM32U5': 160000000,
    };
    return freq[mcu] || 72000000;
}

/** 自动查找匹配的 SVD 文件（用于外设寄存器视图） */
function findSvdFile(toolchain: ToolchainConfig, config: ProjectConfig): string {
    const cltRoot = path.dirname(path.dirname(toolchain.armToolchainBin));
    const svdDir = path.join(cltRoot, 'STMicroelectronics_CMSIS_SVD');
    if (!fs.existsSync(svdDir)) return '';
    try {
        const entries = fs.readdirSync(svdDir);
        const mcuFamily = config.mcu.slice(0, 7);
        for (const entry of entries) {
            if (entry.toUpperCase().includes(mcuFamily.toUpperCase())) {
                return path.join(svdDir, entry).replace(/\\/g, '/');
            }
        }
    } catch {}
    return '';
}
