/**
 * Web Worker - 负责坐标计算和离屏渲染
 */

let config = null;
let getData = null;
let coordinateCache = null;
let canvas = null;
let ctx = null;
let showGrid = true;

// 监听主线程消息
self.onmessage = function(e) {
    const { type, data } = e.data;

    switch (type) {
        case 'init':
            handleInit(data);
            break;
        
        case 'updateViewport':
            handleUpdateViewport(data);
            break;
        
        case 'updateConfig':
            handleUpdateConfig(data);
            break;
        
        default:
            console.warn('Unknown message type:', type);
    }
};

/**
 * 初始化
 */
function handleInit(data) {
    console.log('[Worker] 开始初始化...');
    const startTime = performance.now();

    config = data.config;
    showGrid = data.showGrid !== false;

    // 重建 getData 函数 (从字符串恢复)
    if (data.getDataFunc) {
        // 使用 Function 构造器创建独立的函数
        // 注意：需要提取完整的函数体
        try {
            getData = new Function('row', 'col', data.getDataFunc);
        } catch (e) {
            console.error('[Worker] 创建 getData 函数失败:', e);
            // 创建一个简单的回退函数
            getData = function(row, col) {
                if (row === -1) return col === 0 ? 'ID' : `Col ${col}`;
                if (col === 0) return `${row + 1}`;
                return `R${row}C${col}`;
            };
        }
    }

    // 初始化 Canvas
    if (data.canvas) {
        canvas = data.canvas; // 接收传递的 OffscreenCanvas
        canvas.width = data.canvasWidth;
        canvas.height = data.canvasHeight;
        ctx = canvas.getContext('2d'); // 获取 2D 渲染上下文
    }

    // 计算坐标缓存
    coordinateCache = calculateCoordinateCache(config);

    const endTime = performance.now();
    console.log(`[Worker] 初始化完成,耗时: ${(endTime - startTime).toFixed(2)}ms`);

    // 发送初始化完成消息
    self.postMessage({
        type: 'initialized',
        totalWidth: coordinateCache.totalWidth,
        totalHeight: coordinateCache.totalHeight,
        initTime: endTime - startTime
    });
}

/**
 * 更新视口 - 触发重新渲染
 */
function handleUpdateViewport(data) {
    if (!config || !coordinateCache || !ctx) {
        console.error('[Worker] 未初始化');
        return;
    }

    const startTime = performance.now();

    const viewport = {
        scrollTop: data.scrollTop,
        scrollLeft: data.scrollLeft,
        width: data.width,
        height: data.height
    };

    // 计算可见区域
    const visibleRange = calculateVisibleRange(viewport);

    // 渲染
    render(viewport, visibleRange);

    const endTime = performance.now();
    const renderTime = endTime - startTime;

    // 发送渲染完成消息
    self.postMessage({
        type: 'rendered',
        renderTime: renderTime.toFixed(2),
        visibleCells: (visibleRange.endRow - visibleRange.startRow + 1) * 
                      (visibleRange.endCol - visibleRange.startCol + 1),
        viewport: visibleRange
    });
}

/**
 * 更新配置
 */
function handleUpdateConfig(data) {
    if (data.showGrid !== undefined) {
        showGrid = data.showGrid;
    }
    if (data.bufferSize !== undefined && config) {
        config.bufferSize = data.bufferSize;
    }
}

/**
 * 计算坐标缓存
 */
function calculateCoordinateCache(cfg) {
    console.log('[Worker] 计算坐标缓存...');
    
    // 计算行Y坐标
    const rowYPositions = [0];
    for (let i = 0; i < cfg.rowCount; i++) {
        rowYPositions.push(rowYPositions[i] + cfg.rowHeight);
    }
    
    // 计算列X坐标
    const colXPositions = [0];
    for (let i = 0; i < cfg.colCount; i++) {
        colXPositions.push(colXPositions[i] + cfg.colWidth[i]);
    }
    
    return {
        rowYPositions,
        colXPositions,
        totalHeight: rowYPositions[cfg.rowCount] + cfg.headerHeight,
        totalWidth: colXPositions[cfg.colCount]
    };
}

/**
 * 计算可见区域 (使用二分查找)
 */
function calculateVisibleRange(viewport) {
    const buffer = config.bufferSize;
    
    // 计算可见行范围
    const startRow = Math.max(0, binarySearch(
        coordinateCache.rowYPositions, 
        viewport.scrollTop
    ) - buffer);
    
    const endRow = Math.min(
        config.rowCount - 1,
        binarySearch(
            coordinateCache.rowYPositions, 
            viewport.scrollTop + viewport.height
        ) + buffer
    );
    
    // 计算可见列范围
    const startCol = Math.max(0, binarySearch(
        coordinateCache.colXPositions, 
        viewport.scrollLeft
    ) - buffer);
    
    const endCol = Math.min(
        config.colCount - 1,
        binarySearch(
            coordinateCache.colXPositions, 
            viewport.scrollLeft + viewport.width
        ) + buffer
    );
    
    return { startRow, endRow, startCol, endCol };
}

/**
 * 二分查找
 */
function binarySearch(positions, target) {
    let left = 0;
    let right = positions.length - 1;
    
    while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (positions[mid] < target) {
            left = mid + 1;
        } else {
            right = mid;
        }
    }
    
    return Math.max(0, left - 1);
}

/**
 * 渲染表格
 */
function render(viewport, visibleRange) {
    // 清空画布
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 设置字体
    ctx.font = '17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    ctx.textBaseline = 'middle';
    
    // 渲染表头
    renderHeader(viewport);
    
    // 渲染数据单元格
    renderCells(viewport, visibleRange);
    
    // 渲染网格线
    if (showGrid) {
        renderGrid(viewport, visibleRange);
    }
}

/**
 * 渲染表头
 */
function renderHeader(viewport) {
    const headerHeight = config.headerHeight;
    
    // 表头背景
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, 0, canvas.width, headerHeight);
    
    // 表头边框
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, canvas.width, headerHeight);
    
    // 渲染表头文字
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    
    const startCol = Math.max(0, binarySearch(
        coordinateCache.colXPositions, 
        viewport.scrollLeft
    ));
    
    const endCol = Math.min(
        config.colCount - 1,
        binarySearch(
            coordinateCache.colXPositions, 
            viewport.scrollLeft + viewport.width
        )
    );
    
    for (let col = startCol; col <= endCol; col++) {
        const x = coordinateCache.colXPositions[col] - viewport.scrollLeft;
        const width = config.colWidth[col];
        
        if (x + width < 0 || x > canvas.width) continue;
        
        const text = getData(-1, col);
        
        // 居中绘制
        ctx.fillText(
            text,
            x + width / 2 - ctx.measureText(text).width / 2,
            headerHeight / 2
        );
    }
}

/**
 * 渲染数据单元格
 */
function renderCells(viewport, visibleRange) {
    const headerHeight = config.headerHeight;
    
    ctx.font = '17px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    
    for (let row = visibleRange.startRow; row <= visibleRange.endRow; row++) {
        const y = coordinateCache.rowYPositions[row] - viewport.scrollTop + headerHeight;
        
        if (y + config.rowHeight < headerHeight || y > canvas.height) continue;
        
        // 交替行背景
        if (row % 2 === 0) {
            ctx.fillStyle = '#ffffff';
        } else {
            ctx.fillStyle = '#f8fafc';
        }
        ctx.fillRect(0, y, canvas.width, config.rowHeight);
        
        for (let col = visibleRange.startCol; col <= visibleRange.endCol; col++) {
            const x = coordinateCache.colXPositions[col] - viewport.scrollLeft;
            const width = config.colWidth[col];
            
            if (x + width < 0 || x > canvas.width) continue;
            
            const text = String(getData(row, col));
            
            // 根据列类型设置颜色
            if (col === 0) {
                ctx.fillStyle = '#64748b';
            } else if (text.includes('$')) {
                ctx.fillStyle = '#059669';
            } else if (text.includes('%')) {
                ctx.fillStyle = '#2563eb';
            } else {
                ctx.fillStyle = '#334155';
            }
            
            // 文字居左显示,带padding
            ctx.fillText(
                text,
                x + 8,
                y + config.rowHeight / 2
            );
        }
    }
}

/**
 * 渲染网格线
 */
function renderGrid(viewport, visibleRange) {
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    
    const headerHeight = config.headerHeight;
    
    // 绘制水平线
    for (let row = visibleRange.startRow; row <= visibleRange.endRow + 1; row++) {
        const y = coordinateCache.rowYPositions[row] - viewport.scrollTop + headerHeight;
        
        if (y < headerHeight || y > canvas.height) continue;
        
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(canvas.width, y);
        ctx.stroke();
    }
    
    // 绘制垂直线
    for (let col = visibleRange.startCol; col <= visibleRange.endCol + 1; col++) {
        const x = coordinateCache.colXPositions[col] - viewport.scrollLeft;
        
        if (x < 0 || x > canvas.width) continue;
        
        ctx.beginPath();
        ctx.moveTo(x, headerHeight);
        ctx.lineTo(x, canvas.height);
        ctx.stroke();
    }
}

console.log('[Worker] 已加载');