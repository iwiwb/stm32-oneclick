# STM32 One-Click

**一键编译、烧录、调试 STM32 工程**，状态栏按钮 + 自动检测 + 支持 14 种 MCU + 3 种调试器。

> 专为 VS Code 开发 STM32 打造，替代 STM32CubeIDE，无需离开编辑器。

---

## 功能一览

| 功能 | 说明 |
|------|------|
| 🔨 **一键编译** | 自动 cmake 配置 + Ninja 编译，首次无 build 目录时自动 configure |
| ⚡ **一键烧录** | 通过 OpenOCD 烧录，支持 DAP / ST-Link / J-Link |
| 🐛 **F5 调试** | 集成 Cortex-Debug，支持断点、单步、变量查看 |
| 📊 **外设寄存器** | 自动加载 SVD 文件，调试时查看 GPIO / UART / TIM 等寄存器 |
| 🖥️ **FreeRTOS 感知** | 调试时显示任务列表、堆栈使用 |
| 📈 **SWV 实时变量监控** | ST-Link 专用：不暂停 MCU 即可实时观测变量波形（无需断点） |
| 💾 **内存占用显示** | 编译后状态栏显示 RAM / FLASH 占用 |
| 🎯 **自动工程检测** | 打开工程自动识别 MCU 型号、构建目录、ELF 路径 |
| 🔄 **编译前自动保存** | 点编译前自动保存所有未保存文件 |

---

## 准备工作（必装）

### 1. STM32CubeCLT（编译工具链）

包含 arm-none-eabi-gcc、CMake、Ninja、GDB、SVD 文件。

- 下载：[https://www.st.com/stm32cubeclt](https://www.st.com/stm32cubeclt)
- 安装到：`D:/tool/STM32CubeCLT_1.21.0/`（可自定义）

### 2. OpenOCD（烧录 + 调试服务器）

- 下载：[https://github.com/openocd-org/openocd/releases](https://github.com/openocd-org/openocd/releases)
- 解压到：`D:/tool/openocd-v0.12.0-i686-w64-mingw32/`（可自定义）
- 版本要求：v0.12.0+

### 3. Cortex-Debug（VS Code 扩展，调试用）

在 VS Code 扩展市场搜索 `Cortex-Debug` 安装（作者 marus25）。

---

## 安装 STM32 One-Click

### 方式一：VSIX 安装（推荐）

1. 从 [Releases](https://github.com/iwiwb/stm32-oneclick/releases) 下载 `stm32-oneclick-x.x.x.vsix`
2. VS Code 中 `Ctrl+Shift+P` → `Extensions: Install from VSIX` → 选择文件
3. `Developer: Reload Window`

### 方式二：手动安装

```bash
# 克隆仓库
git clone https://github.com/iwiwb/stm32-oneclick.git
cd stm32-oneclick

# 编译
npm install
npx tsc -p ./

# 打包
npx @vscode/vsce package --allow-missing-repository

# 安装
code --install-extension stm32-oneclick-*.vsix
```

---

## 首次使用

### 1. 设置工具链路径（仅首次）

打开任意 STM32 工程后，扩展会弹出提示，要求设置两个路径：

| 设置项 | 说明 | 示例 |
|--------|------|------|
| OpenOCD 根目录 | 包含 `bin/openocd.exe` 和 `share/openocd/scripts` | `D:/tool/openocd-v0.12.0-i686-w64-mingw32` |
| STM32CubeCLT 根目录 | 包含 `CMake/bin/cmake.exe` 和 `GNU-tools-for-STM32/bin` | `D:/tool/STM32CubeCLT_1.21.0` |

也可在 VS Code 设置中搜索 `stm32-oneclick` 修改。

### 2. 配置工程（自动 / 手动）

打开工程后：
- **自动检测成功** → 直接可用，状态栏显示芯片和调试器
- **自动检测不确定** → 弹窗引导选择芯片型号、编程器、ELF 路径（可跳过，编译后自动修正）

### 3. 开始使用

状态栏右侧 5 个按钮：

```
STM32F1  |  DAP  |  🔧 编译  |  ⚡ 烧录  |  ▶️ 编译+烧录
```

| 操作 | 方式 |
|------|------|
| **切换芯片** | 点击 `STM32F1` → 选 F0/F1/F2/F3/F4/F7/G0/G4/H7/L0/L1/L4/L5/U5 |
| **切换调试器** | 点击 `DAP` → 选 DAP / ST-Link / J-Link |
| **编译** | 点 `🔧 编译` 或 `Ctrl+Shift+B` |
| **烧录** | 点 `⚡ 烧录` |
| **编译+烧录** | 点 `▶️ 编译+烧录` |
| **调试** | 按 `F5` → 选 `[STM32 OneClick] STM32F1 Debug (DAP)` 或 `(ST-Link)` |

---

## SWV 实时变量监控（ST-Link 专用）

> 无需断点，MCU 运行期间实时查看变量变化曲线。

### 硬件要求

- ST-Link/v2 或 v3
- SWO 引脚已连接（ST-Link 的 SWO 引脚 → 目标板 SWO）

### 使用步骤

1. 代码中添加 ITM 发送：

```c
// main() 开头初始化
CoreDebug->DEMCR |= CoreDebug_DEMCR_TRCENA_Msk;
ITM->LAR = 0xC5ACCE55;
ITM->TER |= (1 << 0);

// 循环中发送数据
while (1) {
    ITM->PORT[0].u32 = your_variable;
}
```

2. `F5` → 选 ST-Link 调试
3. 左侧打开 `SWV Decoder` 面板
4. 将 Port 0 添加到图表
5. 按 `F5` 继续运行 → 变量实时显示

---

## 支持的硬件

### 芯片（14 种 STM32 系列）

F0 / F1 / F2 / F3 / F4 / F7 / G0 / G4 / H7 / L0 / L1 / L4 / L5 / U5

### 调试器

| 调试器 | 烧录 | 调试 | SWV 实时监控 |
|--------|------|------|-------------|
| DAP (CMSIS-DAP) | ✅ | ✅ | ❌ |
| ST-Link/v2/v3 | ✅ | ✅ | ✅ |
| J-Link | ✅ | ✅ | ❌（RTT 后续支持） |

---

## 扩展设置

| 设置 | 说明 | 默认值 |
|------|------|--------|
| `stm32-oneclick.openocd.root` | OpenOCD 根目录 | — |
| `stm32-oneclick.stm32cubeclet.root` | STM32CubeCLT 根目录 | — |

---

## 许可证

MIT

---

## 致谢

- [OpenOCD](https://openocd.org/) — 开源调试服务器
- [Cortex-Debug](https://github.com/Marus/cortex-debug) — VS Code ARM 调试扩展
- [STM32CubeCLT](https://www.st.com/stm32cubeclt) — ST 官方命令行工具链
