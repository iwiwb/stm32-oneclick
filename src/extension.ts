import * as vscode from 'vscode';
import { ConfigManager } from './configManager';
import { StatusBarManager } from './statusBarManager';
import { detectProject } from './projectDetector';
import { runBuild } from './buildRunner';
import { runFlash } from './flashRunner';
import { ensureOpenocdConfig, ensureSwoHelperTcl } from './openocdConfigGenerator';
import { syncLaunchJson, syncTasksJson } from './cortexDebugIntegration';
import { runSetupWizard } from './quickSetupWizard';
import { loadToolchainConfig, ALL_MCU, PROGRAMMER_INFO, ProgrammerType } from './types';
import { appendLine } from './outputChannel';

let statusBar: StatusBarManager;
let configManager: ConfigManager;

export function activate(context: vscode.ExtensionContext) {
    configManager = new ConfigManager(context);
    statusBar = new StatusBarManager();

    // 注册命令
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.build', handleBuild)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.flash', handleFlash)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.buildFlash', handleBuildFlash)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.selectMCU', handleSelectMcu)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.selectProgrammer', handleSelectProgrammer)
    );
    context.subscriptions.push(
        vscode.commands.registerCommand('stm32-oneclick.runSetup', handleSetup)
    );

    // 初始化
    initExtension();

    context.subscriptions.push(statusBar);
}

async function initExtension(): Promise<void> {
    const toolchain = loadToolchainConfig();

    // 第一步：确保工具链路径已配置
    if (!toolchain.configured) {
        const setup = await setupToolchain();
        if (!setup) {
            statusBar.hide();
            return;
        }
        // 重新加载工具链配置
        const newToolchain = loadToolchainConfig();
        return initExtensionContinue(newToolchain);
    }

    return initExtensionContinue(toolchain);
}

/** 工具链首次设置引导（带下载链接） */
async function setupToolchain(): Promise<boolean> {
    const DL_OOCD = 'https://github.com/openocd-org/openocd/releases';
    const DL_CLT  = 'https://www.st.com/stm32cubeclt';

    const choice = await vscode.window.showInformationMessage(
        'STM32 One-Click 需要配置工具链路径。请先安装以下工具：\n\n' +
        '1. OpenOCD（烧录工具）\n' +
        '2. STM32CubeCLT（编译工具链 + CMake）',
        { modal: true },
        '设置路径'
    );
    if (!choice) return false;

    // 设置 OpenOCD 根目录
    const openocdRoot = await vscode.window.showInputBox({
        title: 'OpenOCD 根目录',
        prompt: `输入 OpenOCD 根目录（含 bin/openocd.exe）`,
        value: 'D:/tool/openocd-v0.12.0-i686-w64-mingw32',
        validateInput: (v) => {
            try { return require('fs').existsSync(`${v}/bin/openocd.exe`) ? undefined : '未找到 bin/openocd.exe'; }
            catch { return '路径无效'; }
        },
    });
    if (!openocdRoot) return false;

    // 设置 STM32CubeCLT 根目录
    const cltRoot = await vscode.window.showInputBox({
        title: 'STM32CubeCLT 根目录',
        prompt: `输入 STM32CubeCLT 根目录（含 CMake/bin/cmake.exe）`,
        value: 'D:/tool/STM32CubeCLT_1.21.0',
        validateInput: (v) => {
            try { return require('fs').existsSync(`${v}/CMake/bin/cmake.exe`) ? undefined : '未找到 CMake/bin/cmake.exe'; }
            catch { return '路径无效'; }
        },
    });
    if (!cltRoot) return false;

    // 保存
    const wtCfg = vscode.workspace.getConfiguration('stm32-oneclick');
    await wtCfg.update('openocd.root', openocdRoot, vscode.ConfigurationTarget.Global);
    await wtCfg.update('stm32cubeclet.root', cltRoot, vscode.ConfigurationTarget.Global);

    vscode.window.showInformationMessage('工具链配置完成！');
    return true;
}

async function initExtensionContinue(toolchain: import('./types').ToolchainConfig): Promise<void> {
    let config = configManager.load();
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;

    // 始终自动检测当前工程状态，纠正过时的路径
    if (workspaceRoot) {
        const detected = detectProject(workspaceRoot);
        if (detected.buildDir && detected.buildDir !== config.buildDir) {
            config.buildDir = detected.buildDir;
            configManager.save(config);
            appendLine(`[INFO] 构建目录已自动修正: ${detected.buildDir}`);
        }
        if (detected.elfPath && detected.elfPath !== config.elfPath) {
            config.elfPath = detected.elfPath;
            configManager.save(config);
            appendLine(`[INFO] ELF 路径已自动修正: ${detected.elfPath}`);
        }
        if (detected.mcu && detected.mcu !== config.mcu) {
            config.mcu = detected.mcu;
            configManager.save(config);
        }
        if (detected.projectName && detected.projectName !== config.projectName) {
            config.projectName = detected.projectName;
            configManager.save(config);
        }
    }

    // 首次使用：自动检测或手动设置
    if (!config.configured) {
        if (workspaceRoot) {
            const detected = detectProject(workspaceRoot);
            if (detected.mcu && detected.elfPath && detected.buildDir) {
                config.mcu = detected.mcu;
                config.elfPath = detected.elfPath;
                config.buildDir = detected.buildDir;
                config.projectName = detected.projectName || config.projectName;
                config.configured = true;
                configManager.save(config);
            }
        }

        if (!config.configured) {
            statusBar.show();
            statusBar.updateMcu(config.mcu);
            statusBar.updateProgrammer(config.programmer);

            const action = await vscode.window.showInformationMessage(
                '检测到 STM32 工程，是否现在配置？\n（可跳过，编译烧录时会自动检测路径）',
                '配置',
                '跳过'
            );
            if (action === '配置') {
                config = await runSetupWizard(configManager, toolchain);
            }
            // 无论是否配置，都标记为已配置以避免重复弹窗，
            // 编译烧录时会通过文件系统自动检测路径
            config.configured = true;
            configManager.save(config);
        }
    }

    statusBar.updateMcu(config.mcu);
    statusBar.updateProgrammer(config.programmer);
    statusBar.show();

    // 新工程：如果没有任何 CMakeCache.txt，自动执行 cmake 配置
    if (workspaceRoot && !anyCMakeCacheExists(workspaceRoot)) {
        appendLine('[INFO] 新工程，自动运行 cmake 配置...');
        await runBuild(toolchain.cmakeExe, config.buildDir, workspaceRoot);
    }

    // 生成所有编程器的 OpenOCD 配置文件 + SWO 辅助 TCL
    for (const prog of ['dap', 'stlink', 'jlink'] as const) {
        ensureOpenocdConfig(config.mcu, prog, toolchain.openocdConfigDir);
    }
    ensureSwoHelperTcl(toolchain.openocdConfigDir);
    syncLaunchJson(config, toolchain);
    syncTasksJson(config, toolchain);

    appendLine(`STM32 One-Click 已就绪: ${config.mcu} + ${PROGRAMMER_INFO[config.programmer].label}`);
    appendLine(`ELF: ${config.elfPath}  |  构建目录: ${config.buildDir}`);
}

// ---- 命令处理 ----

async function handleBuild(): Promise<void> {
    if (statusBar.isBusy) return;
    const toolchain = loadToolchainConfig();
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const config = configManager.load();

    if (!workspaceRoot) return;
    statusBar.setBusy(true);
    try {
        // 编译前自动保存所有未保存的文件
        await vscode.workspace.saveAll(false);

        const success = await runBuild(toolchain.cmakeExe, config.buildDir, workspaceRoot);
        if (success) {
            // 显示编译结果 + 内存占用
            showBuildResult(workspaceRoot);
            autoSyncAfterBuild(workspaceRoot);
        }
    } finally {
        statusBar.setBusy(false);
    }
}

/** 解析 Ninja 输出中的内存占用并显示 */
function showBuildResult(workspaceRoot: string): void {
    // 从编译输出解析内存占用（已由 buildRunner 写入 outputChannel）
    // 同时检查 .map 文件或 build 输出日志
    const fs = require('fs');
    const path = require('path');
    const config = configManager.load();
    const buildDir = path.join(workspaceRoot, config.buildDir);

    // 尝试读取 .map 文件获取内存信息
    const mapFiles = findFiles(buildDir, '.map');
    let ramInfo = '', flashInfo = '';
    for (const map of mapFiles.slice(0, 1)) {
        try {
            const content = fs.readFileSync(map, 'utf-8');
            const ramMatch = content.match(/RAM:\s+(\d+)\s+[Kk]B/);
            const flashMatch = content.match(/FLASH:\s+(\d+)\s+[Kk]B/);
            if (ramMatch) ramInfo = ramMatch[0];
            if (flashMatch) flashInfo = flashMatch[0];
        } catch {}
    }
    if (ramInfo || flashInfo) {
        const msg = `编译成功 (${flashInfo} / ${ramInfo})`;
        vscode.window.setStatusBarMessage(msg, 5000);
        appendLine(`[INFO] ${msg}`);
    } else {
        vscode.window.setStatusBarMessage('编译成功', 3000);
    }
}

function findFiles(dir: string, ext: string): string[] {
    const fs = require('fs');
    const path = require('path');
    const results: string[] = [];
    try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const fp = path.join(dir, entry.name);
            if (entry.isDirectory() && entry.name !== 'node_modules' && entry.name !== '.git') {
                results.push(...findFiles(fp, ext));
            } else if (entry.name.endsWith(ext)) {
                results.push(fp);
            }
        }
    } catch {}
    return results;
}

/** 编译后自动检查：如果 ELF 路径和配置不一致则自动修正 */
function autoSyncAfterBuild(workspaceRoot: string): void {
    const detected = detectProject(workspaceRoot);
    if (!detected.elfPath || !detected.buildDir) return;

    const config = configManager.load();
    if (config.elfPath !== detected.elfPath || config.buildDir !== detected.buildDir) {
        config.elfPath = detected.elfPath;
        config.buildDir = detected.buildDir;
        config.configured = true;
        configManager.save(config);
        const toolchain = loadToolchainConfig();
        syncLaunchJson(config, toolchain);
        syncTasksJson(config, toolchain);
        appendLine(`[INFO] 已自动同步: ELF=${detected.elfPath}, 构建=${detected.buildDir}`);
    }
}

async function handleFlash(): Promise<void> {
    if (statusBar.isBusy) return;
    const toolchain = loadToolchainConfig();
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const config = configManager.load();

    if (!workspaceRoot) return;

    const cfgFile = ensureOpenocdConfig(config.mcu, config.programmer, toolchain.openocdConfigDir);

    statusBar.setBusy(true);
    try {
        const result = await runFlash(
            toolchain.openocdExe, toolchain.openocdScripts,
            cfgFile, config.elfPath, workspaceRoot
        );
        if (result.success) {
            vscode.window.setStatusBarMessage('烧录成功', 3000);
        } else {
            vscode.window.showErrorMessage('烧录失败，请查看输出面板');
        }
    } finally {
        statusBar.setBusy(false);
    }
}

async function handleBuildFlash(): Promise<void> {
    if (statusBar.isBusy) return;
    const toolchain = loadToolchainConfig();
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    const config = configManager.load();

    if (!workspaceRoot) return;

    const cfgFile = ensureOpenocdConfig(config.mcu, config.programmer, toolchain.openocdConfigDir);

    statusBar.setBusy(true);
    try {
        // 编译前自动保存所有未保存的文件
        await vscode.workspace.saveAll(false);

        const buildOk = await runBuild(toolchain.cmakeExe, config.buildDir, workspaceRoot);
        if (!buildOk) {
            vscode.window.showErrorMessage('编译失败，取消烧录');
            return;
        }
        showBuildResult(workspaceRoot);
        autoSyncAfterBuild(workspaceRoot);
        const result = await runFlash(
            toolchain.openocdExe, toolchain.openocdScripts,
            cfgFile, config.elfPath, workspaceRoot
        );
        if (result.success) {
            vscode.window.setStatusBarMessage('编译+烧录成功', 3000);
        } else {
            vscode.window.showErrorMessage('烧录失败，请查看输出面板');
        }
    } finally {
        statusBar.setBusy(false);
    }
}

async function handleSelectMcu(): Promise<void> {
    const current = configManager.load().mcu;
    const items: vscode.QuickPickItem[] = ALL_MCU.map(m => ({
        label: m,
        description: m === current ? '(当前)' : undefined,
    }));
    const pick = await vscode.window.showQuickPick(items, {
        title: '选择 STM32 芯片',
        placeHolder: '当前: ' + current,
    });
    if (pick) {
        configManager.setMcu(pick.label as any);
        statusBar.updateMcu(pick.label as any);
        vscode.window.showInformationMessage(`芯片已切换为: ${pick.label}`);
    }
}

async function handleSelectProgrammer(): Promise<void> {
    const current = configManager.load().programmer;
    const items: vscode.QuickPickItem[] = (Object.entries(PROGRAMMER_INFO) as [ProgrammerType, typeof PROGRAMMER_INFO[ProgrammerType]][])
        .map(([key, info]) => ({
            label: info.label,
            description: info.desc + (key === current ? ' (当前)' : ''),
            detail: key,
        }));
    const pick = await vscode.window.showQuickPick(items, {
        title: '选择编程器',
        placeHolder: '当前: ' + PROGRAMMER_INFO[current].label,
    });
    if (pick) {
        const prog = pick.detail as ProgrammerType;
        configManager.setProgrammer(prog);
        statusBar.updateProgrammer(prog);
        vscode.window.showInformationMessage(`编程器已切换为: ${PROGRAMMER_INFO[prog].label}`);
    }
}

async function handleSetup(): Promise<void> {
    const toolchain = loadToolchainConfig();
    const config = await runSetupWizard(configManager, toolchain);
    if (config.configured) {
        statusBar.updateMcu(config.mcu);
        statusBar.updateProgrammer(config.programmer);
        statusBar.show();
        // 同步生成文件：所有编程器
        for (const prog of ['dap', 'stlink', 'jlink'] as const) {
            ensureOpenocdConfig(config.mcu, prog, toolchain.openocdConfigDir);
        }
        syncLaunchJson(config, toolchain);
        syncTasksJson(config, toolchain);
        vscode.window.showInformationMessage('设置已更新，launch.json / tasks.json 已同步');
    }
}

/** 检查工程中是否存在任何 CMakeCache.txt */
function anyCMakeCacheExists(workspaceRoot: string): boolean {
    const path = require('path');
    const fs = require('fs');
    const candidates = ['build2', 'build', 'build/Debug', 'build/Release', 'Debug', 'Release'];
    for (const dir of candidates) {
        if (fs.existsSync(path.join(workspaceRoot, dir, 'CMakeCache.txt'))) {
            return true;
        }
    }
    return false;
}

export function deactivate(): void {
    statusBar?.hide();
}
