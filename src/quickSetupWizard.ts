import * as vscode from 'vscode';
import * as path from 'path';
import { ProjectConfig, McuType, ProgrammerType, ALL_MCU, PROGRAMMER_INFO, ToolchainConfig } from './types';
import { ConfigManager } from './configManager';
import { detectProject } from './projectDetector';

export async function runSetupWizard(
    configManager: ConfigManager,
    toolchain: ToolchainConfig
): Promise<ProjectConfig> {
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (!workspaceRoot) {
        throw new Error('未打开工作区');
    }

    // 自动检测
    const detected = detectProject(workspaceRoot);

    let config = configManager.load();

    // 选择 MCU
    const mcuItems: vscode.QuickPickItem[] = ALL_MCU.map(m => ({
        label: m,
        description: detected.mcu === m ? '(已检测到)' : undefined,
    }));
    const mcuPick = await vscode.window.showQuickPick(mcuItems, {
        title: '选择 STM32 芯片型号',
        placeHolder: '选择芯片...',
    });
    if (!mcuPick) return config; // 用户取消
    config.mcu = mcuPick.label as McuType;

    // 选择编程器
    const programmerItems: vscode.QuickPickItem[] = (Object.entries(PROGRAMMER_INFO) as [ProgrammerType, typeof PROGRAMMER_INFO[ProgrammerType]][])
        .map(([key, info]) => ({
            label: info.label,
            description: info.desc,
            detail: key,
        }));
    const progPick = await vscode.window.showQuickPick(programmerItems, {
        title: '选择编程器',
        placeHolder: '选择编程器...',
    });
    if (!progPick) return config;
    config.programmer = progPick.detail as ProgrammerType;

    // 确认 ELF 路径（允许不存在，编译后会自动生成）
    const defaultElf = detected.elfPath
        || config.elfPath
        || `${detected.buildDir || config.buildDir || 'build'}/${detected.projectName || config.projectName || 'firmware'}.elf`;
    const elfPath = await vscode.window.showInputBox({
        title: 'ELF 文件路径（不存在也没关系，编译后生成）',
        value: defaultElf,
        prompt: '编译后会自动检测并修正此路径',
    });
    if (!elfPath) return config;
    config.elfPath = elfPath;

    // 确认构建目录
    const buildDir = await vscode.window.showInputBox({
        title: '构建目录',
        value: detected.buildDir || config.buildDir || 'build',
        prompt: '输入 CMake 构建目录名称',
    });
    if (!buildDir) return config;
    config.buildDir = buildDir;

    config.projectName = detected.projectName || config.projectName;
    config.configured = true;
    configManager.save(config);

    vscode.window.showInformationMessage(
        `STM32 One-Click 已就绪: ${config.mcu} + ${config.programmer.toUpperCase()}`
    );

    return config;
}
