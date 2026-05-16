import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import { McuType } from './types';

interface DetectedInfo {
    mcu: McuType | undefined;
    elfPath: string;
    buildDir: string;
    projectName: string;
}

/**
 * 自动检测 STM32 工程信息
 */
export function detectProject(workspaceRoot: string): DetectedInfo {
    const result: DetectedInfo = {
        mcu: undefined,
        elfPath: '',
        buildDir: '',
        projectName: '',
    };

    // 1. 从 CMakeLists.txt 解析工程名
    const cmakePath = path.join(workspaceRoot, 'CMakeLists.txt');
    if (fs.existsSync(cmakePath)) {
        const content = fs.readFileSync(cmakePath, 'utf-8');
        // project(XXX ...)
        const projMatch = content.match(/project\s*\(\s*(\w+)/i);
        if (projMatch) {
            result.projectName = projMatch[1];
        }
    }

    // 2. 从 .ioc 文件检测 MCU 型号
    result.mcu = detectMcuFromIoc(workspaceRoot);
    if (!result.mcu) {
        // 从 CMakeLists.txt 中的 -D 定义检测
        result.mcu = detectMcuFromCmake(workspaceRoot);
    }
    if (!result.mcu) {
        // 从链接脚本检测
        result.mcu = detectMcuFromLinker(workspaceRoot);
    }

    // 3. 搜索 ELF 文件
    const elfInfo = findElfFile(workspaceRoot, result.projectName);
    if (elfInfo) {
        result.elfPath = elfInfo.elfPath;
        result.buildDir = elfInfo.buildDir;
    } else {
        // 没有 ELF（新工程未编译）：根据 CMakeCache.txt 推断构建目录
        const buildDir = findBuildDirByCache(workspaceRoot, result.projectName);
        if (buildDir) {
            result.buildDir = buildDir;
            result.elfPath = `${buildDir}/${result.projectName || 'firmware'}.elf`;
        }
    }

    return result;
}

/** 没有 ELF 时，根据 CMakeCache.txt 找到构建目录 */
function findBuildDirByCache(workspaceRoot: string, projectName: string): string | undefined {
    const candidates = ['build2', 'build', 'build/Debug', 'build/Release', 'Debug', 'Release'];
    for (const dir of candidates) {
        if (fs.existsSync(path.join(workspaceRoot, dir, 'CMakeCache.txt'))) {
            return dir;
        }
    }
    return undefined;
}

const MCU_PATTERNS: Array<{ mcu: McuType; pattern: RegExp }> = [
    { mcu: 'STM32F0', pattern: /STM32F0/i },
    { mcu: 'STM32F1', pattern: /STM32F1|STM32F103/i },
    { mcu: 'STM32F2', pattern: /STM32F2/i },
    { mcu: 'STM32F3', pattern: /STM32F3/i },
    { mcu: 'STM32F4', pattern: /STM32F4/i },
    { mcu: 'STM32F7', pattern: /STM32F7/i },
    { mcu: 'STM32G0', pattern: /STM32G0/i },
    { mcu: 'STM32G4', pattern: /STM32G4/i },
    { mcu: 'STM32H7', pattern: /STM32H7/i },
    { mcu: 'STM32L0', pattern: /STM32L0/i },
    { mcu: 'STM32L1', pattern: /STM32L1/i },
    { mcu: 'STM32L4', pattern: /STM32L4/i },
    { mcu: 'STM32L5', pattern: /STM32L5/i },
    { mcu: 'STM32U5', pattern: /STM32U5/i },
];

function detectMcuFromContent(content: string): McuType | undefined {
    for (const { mcu, pattern } of MCU_PATTERNS) {
        if (pattern.test(content)) return mcu;
    }
    return undefined;
}

function detectMcuFromIoc(workspaceRoot: string): McuType | undefined {
    const iocFiles = findFilesRecursive(workspaceRoot, /\.ioc$/);
    for (const iocFile of iocFiles) {
        try {
            const content = fs.readFileSync(iocFile, 'utf-8');
            const mcu = detectMcuFromContent(content);
            if (mcu) return mcu;
        } catch {
            // 忽略读取错误
        }
    }
    return undefined;
}

function detectMcuFromCmake(workspaceRoot: string): McuType | undefined {
    const cmakePath = path.join(workspaceRoot, 'CMakeLists.txt');
    if (!fs.existsSync(cmakePath)) return undefined;
    const content = fs.readFileSync(cmakePath, 'utf-8');
    return detectMcuFromContent(content);
}

function detectMcuFromLinker(workspaceRoot: string): McuType | undefined {
    const ldFiles = findFilesRecursive(workspaceRoot, /\.ld$/);
    for (const ldFile of ldFiles) {
        try {
            const content = fs.readFileSync(ldFile, 'utf-8');
            const mcu = detectMcuFromContent(content);
            if (mcu) return mcu;
        } catch {
            // 忽略
        }
    }
    return undefined;
}

interface ElfResult {
    elfPath: string;
    buildDir: string;
}

function findElfFile(workspaceRoot: string, projectName: string): ElfResult | undefined {
    // build2 优先级最高（用户自定义构建目录），且排除 build/Debug (STM32CubeIDE 构建)
    const buildDirs = ['build2', 'build', 'build/Debug', 'build/Release', 'Debug', 'Release'];
    const candidates: Array<{ elfPath: string; buildDir: string; mtime: number; isBuild2: boolean }> = [];

    for (const dir of buildDirs) {
        const fullDir = path.join(workspaceRoot, dir);
        if (!fs.existsSync(fullDir)) continue;

        const elfFiles = findFilesRecursive(fullDir, /\.elf$/);
        for (const elfFile of elfFiles) {
            const stat = fs.statSync(elfFile);
            const relPath = path.relative(workspaceRoot, elfFile).replace(/\\/g, '/');
            candidates.push({
                elfPath: relPath,
                buildDir: dir,
                mtime: stat.mtimeMs,
                isBuild2: dir === 'build2',
            });
        }
    }

    if (candidates.length === 0) return undefined;

    // build2 优先，其次按工程名匹配，最后按修改时间
    candidates.sort((a, b) => {
        if (a.isBuild2 !== b.isBuild2) return a.isBuild2 ? -1 : 1;
        return b.mtime - a.mtime;
    });

    if (projectName) {
        const matched = candidates.filter(c =>
            c.elfPath.toLowerCase().includes(projectName.toLowerCase())
        );
        if (matched.length > 0) {
            return { elfPath: matched[0].elfPath, buildDir: matched[0].buildDir };
        }
    }

    return { elfPath: candidates[0].elfPath, buildDir: candidates[0].buildDir };
}

/** 递归查找文件 */
function findFilesRecursive(dir: string, pattern: RegExp): string[] {
    const results: string[] = [];
    try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            // 跳过 node_modules 和 .git
            if (entry.name === 'node_modules' || entry.name === '.git') continue;
            const fullPath = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                results.push(...findFilesRecursive(fullPath, pattern));
            } else if (pattern.test(entry.name)) {
                results.push(fullPath);
            }
        }
    } catch {
        // 目录无权访问则跳过
    }
    return results;
}
