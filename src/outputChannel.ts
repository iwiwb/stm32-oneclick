import * as vscode from 'vscode';

let _channel: vscode.OutputChannel | undefined;

export function getOutputChannel(): vscode.OutputChannel {
    if (!_channel) {
        _channel = vscode.window.createOutputChannel('STM32 One-Click', { log: true });
    }
    return _channel;
}

export function showOutput(preserveFocus: boolean = false): void {
    const channel = getOutputChannel();
    channel.show(preserveFocus);
}

export function appendLine(text: string): void {
    const channel = getOutputChannel();
    channel.appendLine(text);
}

export function logInfo(msg: string): void {
    const channel = getOutputChannel();
    channel.appendLine(`[INFO] ${msg}`);
}

export function logError(msg: string): void {
    const channel = getOutputChannel();
    channel.appendLine(`[ERROR] ${msg}`);
}
