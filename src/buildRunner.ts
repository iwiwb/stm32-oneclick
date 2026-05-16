import * as cp from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { appendLine, logError, showOutput } from './outputChannel';

function findBuildDir(workspaceRoot: string, configured: string): string {
    if (fs.existsSync(path.join(workspaceRoot, configured, 'CMakeCache.txt'))) {
        return configured;
    }
    const candidates = ['build2', 'build', 'build/Debug', 'build/Release', 'Debug', 'Release'];
    for (const dir of candidates) {
        if (fs.existsSync(path.join(workspaceRoot, dir, 'CMakeCache.txt'))) {
            return dir;
        }
    }
    return configured;
}

/** 检测可用的 cmake 工具链参数 */
function detectToolchainArg(workspaceRoot: string): string {
    // 检查项目中是否有 cmake toolchain 文件
    const candidates = [
        'cmake/gcc-arm-none-eabi.cmake',
        'cmake/arm-none-eabi.cmake',
        'toolchain.cmake',
        'cmake/toolchain.cmake',
    ];
    for (const tc of candidates) {
        if (fs.existsSync(path.join(workspaceRoot, tc))) {
            return `-DCMAKE_TOOLCHAIN_FILE=${tc}`;
        }
    }
    return '';
}

export async function runBuild(
    cmakeExe: string,
    buildDir: string,
    workspaceRoot: string
): Promise<boolean> {
    const actualDir = findBuildDir(workspaceRoot, buildDir);

    appendLine(`\n========== 开始编译: ${actualDir} ==========`);
    showOutput(false);

    const cacheFile = path.join(workspaceRoot, actualDir, 'CMakeCache.txt');

    // 如果没有 CMakeCache.txt，自动运行 cmake 配置
    if (!fs.existsSync(cacheFile)) {
        appendLine(`[INFO] CMakeCache.txt 不存在，自动运行 cmake 配置...`);

        const toolchainArg = detectToolchainArg(workspaceRoot);
        const configureArgs = ['-S', '.', '-B', actualDir, '-G', 'Ninja'];
        if (toolchainArg) {
            configureArgs.push(toolchainArg);
        }

        appendLine(`[INFO] cmake ${configureArgs.join(' ')}`);

        const configureOk = await new Promise<boolean>((resolve) => {
            const proc = cp.spawn(cmakeExe, configureArgs, { cwd: workspaceRoot });
            proc.stdout.on('data', (d: Buffer) => appendLine(d.toString().trimEnd()));
            proc.stderr.on('data', (d: Buffer) => appendLine(d.toString().trimEnd()));
            proc.on('close', (code) => resolve(code === 0));
            proc.on('error', (err) => {
                logError(`cmake 配置失败: ${err.message}`);
                resolve(false);
            });
        });

        if (!configureOk) {
            logError('cmake 配置失败，请检查工具链路径');
            showOutput(false);
            return false;
        }
        appendLine('[INFO] cmake 配置完成');
    }

    // 执行编译
    return new Promise<boolean>((resolve) => {
        const proc = cp.spawn(cmakeExe, ['--build', actualDir], {
            cwd: workspaceRoot,
        });

        proc.stdout.on('data', (data: Buffer) => {
            appendLine(data.toString().trimEnd());
        });

        proc.stderr.on('data', (data: Buffer) => {
            appendLine(data.toString().trimEnd());
        });

        proc.on('close', (code) => {
            if (code === 0) {
                appendLine('========== 编译成功 ==========');
                resolve(true);
            } else {
                logError(`编译失败，退出码: ${code}`);
                showOutput(false);
                resolve(false);
            }
        });

        proc.on('error', (err) => {
            logError(`无法启动 cmake: ${err.message}`);
            showOutput(false);
            resolve(false);
        });
    });
}
