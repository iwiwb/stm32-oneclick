import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { appendLine, showOutput, logError } from './outputChannel';

export interface FlashResult {
    success: boolean;
    exitCode: number;
}

export async function runFlash(
    openocdExe: string,
    openocdScripts: string,
    configFile: string,
    elfPath: string,
    workspaceRoot: string
): Promise<FlashResult> {
    appendLine(`\n========== 开始烧录 ==========`);
    appendLine(`配置: ${configFile}`);
    appendLine(`目标: ${elfPath}`);
    showOutput(false);

    // 验证文件存在
    if (!fs.existsSync(openocdExe)) {
        logError(`OpenOCD 不存在: ${openocdExe}`);
        showOutput(false);
        return { success: false, exitCode: -1 };
    }
    if (!fs.existsSync(configFile)) {
        logError(`OpenOCD 配置文件不存在: ${configFile}`);
        showOutput(false);
        return { success: false, exitCode: -1 };
    }

    const elfFullPath = path.join(workspaceRoot, elfPath);
    if (!fs.existsSync(elfFullPath)) {
        logError(`ELF 文件不存在: ${elfFullPath}`);
        showOutput(false);
        return { success: false, exitCode: -1 };
    }

    // 强制用正斜杠避免转义
    const elfNormalized = elfFullPath.replace(/\\/g, '/');

    return new Promise<FlashResult>((resolve) => {
        const proc = cp.spawn(
            openocdExe,
            [
                '-s', openocdScripts,
                '-f', configFile,
                '-c', `program ${elfNormalized} verify reset exit`,
            ],
            { cwd: workspaceRoot }
        );

        proc.stdout.on('data', (data: Buffer) => {
            appendLine(data.toString().trimEnd());
        });

        proc.stderr.on('data', (data: Buffer) => {
            appendLine(data.toString().trimEnd());
        });

        proc.on('close', (code) => {
            const exitCode = code ?? -1;
            if (exitCode === 0) {
                appendLine('========== 烧录成功 ==========');
            } else {
                logError(`烧录失败，退出码: ${exitCode}`);
                showOutput(false);
            }
            resolve({ success: exitCode === 0, exitCode });
        });

        proc.on('error', (err) => {
            logError(`无法启动 OpenOCD: ${err.message}`);
            showOutput(false);
            resolve({ success: false, exitCode: -1 });
        });
    });
}
