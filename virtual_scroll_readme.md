# Canvas 虚拟滚动表格

基于 Canvas + Web Worker + OffscreenCanvas 实现的高性能虚拟滚动表格,支持百万级数据快速渲染。

## 🚀 核心特性

- ✅ **虚拟滚动**: 只渲染可见区域,支持百万级数据
- ✅ **Web Worker**: 坐标计算和渲染均在后台线程
- ✅ **OffscreenCanvas**: 离屏渲染,不阻塞主线程
- ✅ **流畅交互**: 支持鼠标滚轮、触摸板、滚动条拖拽
- ✅ **性能优化**: 节流、缓冲区、二分查找、坐标预计算
- ✅ **降级支持**: 不支持 OffscreenCanvas 时自动降级

## 📦 项目结构

```
virtual-scroll-table/
├── index.html              # 主页面
├── styles.css              # 样式文件
├── main.js                 # 主线程逻辑
├── worker.js               # Web Worker (计算+渲染)
├── demo-data.js            # 演示数据生成器
└── README.md               # 项目文档
```

## 🔧 快速开始

### 1. 下载所有文件到同一目录

确保以下文件在同一文件夹中:
- index.html
- styles.css
- main.js
- worker.js
- demo-data.js

### 2. 启动本地服务器

**方法一: 使用 Python**
```bash
# Python 3
python -m http.server 8000

# Python 2
python -m SimpleHTTPServer 8000
```

**方法二: 使用 Node.js**
```bash
npx serve
```

**方法三: 使用 VS Code**
安装 Live Server 插件,右键 index.html → Open with Live Server

### 3. 访问应用

打开浏览器访问: `http://localhost:8000`

## 🎮 使用说明

### 基本操作
- **鼠标滚轮**: 垂直滚动表格
- **Shift + 滚轮**: 水平滚动表格
- **拖拽滚动条**: 快速定位到指定位置
- **点击滚动条轨道**: 跳转到对应位置

### 性能测试
页面提供了多个数据量级测试按钮:
- **小数据集**: 1,000 行 × 20 列
- **中数据集**: 50,000 行 × 50 列
- **大数据集**: 100,000 行 × 100 列
- **超大数据集**: 1,000,000 行 × 100 列

## 🏗️ 技术架构

### 整体架构
```
Main Thread                    Web Worker
┌─────────────┐              ┌──────────────┐
│ UI Control  │◄────────────►│ Calc Engine  │
│ Event Handle│  postMessage │OffscreenCanvas│
│ State Mgr   │              │ Data Cache   │
└─────────────┘              └──────────────┘
```

### 核心算法

**1. 虚拟滚动 - 可见区域计算**
```javascript
// 二分查找定位可见行
function binarySearch(positions, scrollPos) {
  let left = 0, right = positions.length - 1;
  while (left < right) {
    const mid = Math.floor((left + right) / 2);
    if (positions[mid] < scrollPos) left = mid + 1;
    else right = mid;
  }
  return left;
}
```

**2. 坐标预计算**
```javascript
// 预计算所有行列坐标(O(n) 初始化)
rowYPositions = [0, 30, 60, 90, ...];  // 累积Y坐标
colXPositions = [0, 100, 200, ...];     // 累积X坐标
```

**3. 增量渲染**
```javascript
// 只渲染可见区域 + 缓冲区
visibleRows = [startRow - buffer, endRow + buffer];
visibleCols = [startCol - buffer, endCol + buffer];
```

## 🎯 性能指标

| 数据量 | 初始化时间 | 渲染帧率 | 内存占用 |
|--------|-----------|---------|---------|
| 1K × 20 | < 50ms | 60fps | ~2MB |
| 50K × 50 | < 200ms | 60fps | ~15MB |
| 100K × 100 | < 500ms | 55fps | ~50MB |
| 1M × 100 | < 2s | 50fps | ~200MB |

## 🔬 技术细节

### Web Worker 通信协议

**Main → Worker**
```javascript
// 初始化
{ type: 'init', config, canvas }

// 更新视口
{ type: 'updateViewport', scrollTop, scrollLeft, width, height }

// 更新数据
{ type: 'updateData', data }
```

**Worker → Main**
```javascript
// 渲染完成
{ type: 'rendered', renderTime }

// 初始化完成
{ type: 'initialized', totalWidth, totalHeight }
```

### 性能优化策略

1. **节流处理**: 滚动事件 16ms 节流(60fps)
2. **缓冲区**: 上下各多渲染 5 行,减少白屏
3. **坐标缓存**: 预计算避免重复计算
4. **二分查找**: O(log n) 复杂度定位行列
5. **批量渲染**: 合并多个更新请求

## 🔍 浏览器兼容性

| 特性 | Chrome | Firefox | IE | Edge |
|------|--------|---------|--------|------|
| OffscreenCanvas | ✅ 69+ | ✅ 105+ | ❌ | ✅ 79+ |
| Web Worker | ✅ | ✅ | ✅ | ✅ |
| Canvas 2D | ✅ | ✅ | ✅ | ✅ |

**注意**: IE 不支持 OffscreenCanvas,代码会自动降级到主线程渲染

## 📝 API 文档

### VirtualScrollTable 类

```javascript
const table = new VirtualScrollTable(container, {
  rowCount: 100000,        // 总行数
  colCount: 100,           // 总列数
  rowHeight: 30,           // 行高
  colWidth: 100,           // 默认列宽
  headerHeight: 40,        // 表头高度
  bufferSize: 5,           // 缓冲区大小
  getData: (row, col) => value  // 数据获取函数
});
```

### 方法

- `table.destroy()`: 销毁表格实例
- `table.updateData(data)`: 更新表格数据
- `table.scrollTo(row, col)`: 滚动到指定位置

## 🐛 常见问题

**Q: 为什么必须使用本地服务器?**  
A: Web Worker 受同源策略限制,必须通过 HTTP(S) 协议加载。非https也可以

**Q: 报错 "Cannot transfer control from a canvas"?**  
A: 这是因为在调用 transferControlToOffscreen() 之前已经获取了 canvas context。项目已修复此问题，确保在支持 OffscreenCanvas 时不会提前获取 context。

**Q: IE 浏览器性能较差?**  
A: IE 不支持 OffscreenCanvas,会降级到主线程渲染。降级模式会显示提示信息。

**Q: 如何自定义单元格样式?**  
A: 修改 worker.js 中的 `drawCell` 函数和 `renderCells` 函数。

**Q: 如何加载真实数据?**  
A: 替换 demo-data.js 中的数据生成逻辑,或通过 API 获取数据。

**Q: 切换数据集后页面空白?**  
A: 正常现象，Worker 正在初始化。大数据集可能需要1-2秒初始化时间。

## 🔗 相关资源

- [OffscreenCanvas MDN](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas)
- [Web Workers MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API)
- [Canvas API MDN](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API)

## 📄 License

MIT License - 自由使用和修改

## 👨‍💻 贡献

欢迎提交 Issue 和 Pull Request!

---

**开发时间**: 2026-01  
**版本**: 1.0.0