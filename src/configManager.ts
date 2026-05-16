import * as vscode from 'vscode';
import { ProjectConfig, McuType, ProgrammerType, defaultProjectConfig } from './types';

const STATE_KEY = 'projectConfig';

export class ConfigManager {
    constructor(private context: vscode.ExtensionContext) {}

    /** 读取工程配置，不存在则返回默认 */
    load(): ProjectConfig {
        const saved = this.context.workspaceState.get<ProjectConfig>(STATE_KEY);
        if (saved) {
            return { ...defaultProjectConfig(), ...saved };
        }
        return defaultProjectConfig();
    }

    /** 保存工程配置 */
    save(config: ProjectConfig): void {
        this.context.workspaceState.update(STATE_KEY, config);
    }

    /** 更新 MCU */
    setMcu(mcu: McuType): void {
        const config = this.load();
        config.mcu = mcu;
        this.save(config);
    }

    /** 更新编程器 */
    setProgrammer(programmer: ProgrammerType): void {
        const config = this.load();
        config.programmer = programmer;
        this.save(config);
    }

    /** 完整更新配置 */
    update(partial: Partial<ProjectConfig>): void {
        const config = { ...this.load(), ...partial };
        this.save(config);
    }
}
