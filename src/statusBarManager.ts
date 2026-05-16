import * as vscode from 'vscode';
import { McuType, ProgrammerType, PROGRAMMER_INFO } from './types';

export class StatusBarManager {
    private mcuItem: vscode.StatusBarItem;
    private programmerItem: vscode.StatusBarItem;
    private buildItem: vscode.StatusBarItem;
    private flashItem: vscode.StatusBarItem;
    private buildFlashItem: vscode.StatusBarItem;
    private busy = false;

    constructor() {
        // 使用高优先级 (10000+) 确保不被其他扩展挤掉
        // VS Code Right 对齐：数字越大越靠右
        this.mcuItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 10005
        );
        this.mcuItem.command = 'stm32-oneclick.selectMCU';
        this.mcuItem.tooltip = '点击选择 STM32 芯片型号';

        this.programmerItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 10004
        );
        this.programmerItem.command = 'stm32-oneclick.selectProgrammer';
        this.programmerItem.tooltip = '点击切换编程器 (DAP / ST-Link)';

        this.buildItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 10003
        );
        this.buildItem.command = 'stm32-oneclick.build';
        this.buildItem.text = '$(tools) 编译';
        this.buildItem.tooltip = '编译工程 (Ctrl+Shift+B)';

        this.flashItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 10002
        );
        this.flashItem.command = 'stm32-oneclick.flash';
        this.flashItem.text = '$(zap) 烧录';
        this.flashItem.tooltip = '仅烧录 (F7)';

        this.buildFlashItem = vscode.window.createStatusBarItem(
            vscode.StatusBarAlignment.Right, 10001
        );
        this.buildFlashItem.command = 'stm32-oneclick.buildFlash';
        this.buildFlashItem.text = '$(debug-start) 编译+烧录';
        this.buildFlashItem.tooltip = '编译并烧录 (F6)';
    }

    show(): void {
        this.mcuItem.show();
        this.programmerItem.show();
        this.buildItem.show();
        this.flashItem.show();
        this.buildFlashItem.show();
    }

    hide(): void {
        this.mcuItem.hide();
        this.programmerItem.hide();
        this.buildItem.hide();
        this.flashItem.hide();
        this.buildFlashItem.hide();
    }

    updateMcu(mcu: McuType): void {
        this.mcuItem.text = `$(circuit-board) ${mcu}`;
    }

    updateProgrammer(p: ProgrammerType): void {
        this.programmerItem.text = `$(plug) ${PROGRAMMER_INFO[p].label}`;
    }

    setBusy(busy: boolean): void {
        this.busy = busy;
        if (busy) {
            this.buildItem.text = '$(sync~spin) 编译';
            this.flashItem.text = '$(sync~spin) 烧录';
            this.buildFlashItem.text = '$(sync~spin) 编译+烧录';
            this.buildItem.command = undefined;
            this.flashItem.command = undefined;
            this.buildFlashItem.command = undefined;
        } else {
            this.buildItem.text = '$(tools) 编译';
            this.flashItem.text = '$(zap) 烧录';
            this.buildFlashItem.text = '$(debug-start) 编译+烧录';
            this.buildItem.command = 'stm32-oneclick.build';
            this.flashItem.command = 'stm32-oneclick.flash';
            this.buildFlashItem.command = 'stm32-oneclick.buildFlash';
        }
    }

    get isBusy(): boolean { return this.busy; }

    dispose(): void {
        this.mcuItem.dispose();
        this.programmerItem.dispose();
        this.buildItem.dispose();
        this.flashItem.dispose();
        this.buildFlashItem.dispose();
    }
}
