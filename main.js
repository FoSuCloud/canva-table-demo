/**
 * 主线程 - UI控制和事件处理
 */

class VirtualScrollTable {
    constructor(container) {
        this.container = container;
        this.canvas = document.getElementById('canvas');
        this.ctx = null; // 延迟初始化，避免阻止 transferControlToOffscreen
        
        // 状态
        this.scrollTop = 0;
        this.scrollLeft = 0;
        this.totalWidth = 0;
        this.totalHeight = 0;
        this.config = null;
        this.getData = null;
        
        // Worker
        this.worker = null;
        this.offscreenCanvas = null;
        this.supportsOffscreen = typeof OffscreenCanvas !== 'undefined';
        
        // 性能统计
        this.fps = 60;
        this.lastFrameTime = performance.now();
        this.frameCount = 0;
        
        // 滚动条
        this.vScrollbar = document.getElementById('vScrollbar');
        this.hScrollbar = document.getElementById('hScrollbar');
        this.vThumb = document.getElementById('vThumb');
        this.hThumb = document.getElementById('hThumb');
        
        this.isDraggingVScroll = false;
        this.isDraggingHScroll = false;
        this.dragStartY = 0;
        this.dragStartX = 0;
        this.dragStartScrollTop = 0;
        this.dragStartScrollLeft = 0;
        
        this.initCanvas();
        this.checkOffscreenSupport();
        this.initEventListeners();
    }

    /**
     * 检查 OffscreenCanvas 支持
     */
    checkOffscreenSupport() {
        this.supportsOffscreen = typeof OffscreenCanvas !== 'undefined';
        console.log('OffscreenCanvas支持:', this.supportsOffscreen);
        
        const badge = document.getElementById('offscreenBadge');
        if (this.supportsOffscreen) {
            badge.textContent = 'OffscreenCanvas ✓';
            badge.className = 'badge badge-info';
        } else {
            badge.textContent = 'OffscreenCanvas ✗ (降级)';
            badge.className = 'badge badge-secondary';
        }
    }

    /**
     * 初始化 Canvas
     */
    initCanvas() {
        const rect = this.container.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        
        this.canvas.width = rect.width * dpr;
        this.canvas.height = rect.height * dpr;
        this.canvas.style.width = rect.width + 'px';
        this.canvas.style.height = rect.height + 'px';
        
        // 只有在不支持 OffscreenCanvas 时才获取 context
        if (!this.supportsOffscreen && !this.ctx) {
            this.ctx = this.canvas.getContext('2d', { alpha: false });
            this.ctx.scale(dpr, dpr);
        }
        
        this.viewportWidth = rect.width;
        this.viewportHeight = rect.height;
    }

    /**
     * 初始化事件监听
     */
    initEventListeners() {
        // 鼠标滚轮
        this.canvas.addEventListener('wheel', this.handleWheel.bind(this), { passive: false });
        
        // 窗口大小改变
        window.addEventListener('resize', this.throttle(() => {
            this.initCanvas();
            this.updateViewport();
        }, 200));
        
        // 垂直滚动条
        this.vThumb.addEventListener('mousedown', this.handleVScrollMouseDown.bind(this));
        this.vScrollbar.addEventListener('mousedown', this.handleVScrollbarClick.bind(this));
        
        // 水平滚动条
        this.hThumb.addEventListener('mousedown', this.handleHScrollMouseDown.bind(this));
        this.hScrollbar.addEventListener('mousedown', this.handleHScrollbarClick.bind(this));
        
        // 全局鼠标事件
        document.addEventListener('mousemove', this.handleMouseMove.bind(this));
        document.addEventListener('mouseup', this.handleMouseUp.bind(this));
    }

    /**
     * 加载数据
     */
    async loadData(dataConfig) {
        const { config, getData } = dataConfig;
        this.config = config;
        this.getData = getData;
        
        console.log('开始加载数据:', config);
        this.showLoading(true);
        
        try {
            // 创建 Worker
            if (this.worker) {
                this.worker.terminate(); // 终止旧的 Worker
            }
            
            this.worker = new Worker('worker.js');
            this.worker.onmessage = this.handleWorkerMessage.bind(this);
            
            // 准备传输的 Canvas
            let transferCanvas = null;
            let transferList = []; // 可转移对象列表,转移所有权
            
            if (this.supportsOffscreen) {
                // 确保 canvas 没有被获取过 context
                if (!this.offscreenCanvas) {
                    this.offscreenCanvas = this.canvas.transferControlToOffscreen(); // 转移控制权到 OffscreenCanvas
                }
                transferCanvas = this.offscreenCanvas; // 得到 OffscreenCanvas对象
                transferList = [transferCanvas];
            } else {
                // 降级模式：初始化主线程的 context
                if (!this.ctx) {
                    this.ctx = this.canvas.getContext('2d', { alpha: false });
                    const dpr = window.devicePixelRatio || 1;
                    this.ctx.scale(dpr, dpr);
                }
            }
            
            // 发送初始化消息
            // 提取函数体（去掉 function 声明部分）
            const getDataString = getData.toString();
            let getDataFunc = '';
            
            // 匹配函数体内容
            const match = getDataString.match(/function[^{]*\{([\s\S]*)\}$/);
            if (match) {
                getDataFunc = match[1];
            } else {
                // 可能是箭头函数
                const arrowMatch = getDataString.match(/\([^)]*\)\s*=>\s*\{([\s\S]*)\}$/);
                if (arrowMatch) {
                    getDataFunc = arrowMatch[1];
                } else {
                    // 单行箭头函数
                    const simpleArrowMatch = getDataString.match(/\([^)]*\)\s*=>\s*(.+)$/);
                    if (simpleArrowMatch) {
                        getDataFunc = `return ${simpleArrowMatch[1]};`;
                    }
                }
            }
            
            const initData = {
                config: config,
                getDataFunc: getDataFunc,
                canvas: transferCanvas, // 关键点: 传输 OffscreenCanvas
                canvasWidth: this.canvas.width,
                canvasHeight: this.canvas.height,
                showGrid: document.getElementById('showGrid').checked
            };
            // 发送初始化消息
            if (this.supportsOffscreen && transferList.length > 0) {
                this.worker.postMessage({ type: 'init', data: initData }, transferList);
            } else {
                this.worker.postMessage({ type: 'init', data: initData });
            }
            
        } catch (error) {
            console.error('加载数据失败:', error);
            this.showLoading(false);
            alert('加载数据失败: ' + error.message);
        }
    }

    /**
     * 处理 Worker 消息
     */
    handleWorkerMessage(e) {
        const { type, data } = e.data;
        
        switch (type) {
            case 'initialized':
                this.handleInitialized(e.data);
                break;
            
            case 'rendered':
                this.handleRendered(e.data);
                break;
            
            default:
                console.warn('Unknown worker message:', type);
        }
    }

    /**
     * 初始化完成
     */
    handleInitialized(data) {
        console.log('Worker 初始化完成:', data);
        
        this.totalWidth = data.totalWidth;
        this.totalHeight = data.totalHeight;
        
        console.log('总尺寸:', {
            totalWidth: this.totalWidth,
            totalHeight: this.totalHeight,
            viewportWidth: this.viewportWidth,
            viewportHeight: this.viewportHeight
        });
        
        this.updateScrollbars();
        this.updateViewport();
        this.updateStats();
        
        this.showLoading(false);
    }

    /**
     * 渲染完成
     */
    handleRendered(data) {
        // 如果不支持 OffscreenCanvas,需要在主线程渲染
        if (!this.supportsOffscreen) {
            this.renderFallback();
        }
        
        // 更新性能统计
        this.updatePerformanceStats(data);
        
        // 更新 FPS
        this.updateFPS();
    }

    /**
     * 降级渲染 (主线程)
     */
    renderFallback() {
        if (!this.ctx || !this.config) return;
        
        // 简化版渲染
        const headerHeight = this.config.headerHeight;
        
        // 背景
        this.ctx.fillStyle = '#f8fafc';
        this.ctx.fillRect(0, 0, this.viewportWidth, this.viewportHeight);
        
        // 表头
        this.ctx.fillStyle = '#f1f5f9';
        this.ctx.fillRect(0, 0, this.viewportWidth, headerHeight);
        
        // 提示文字 - 增大字号
        this.ctx.fillStyle = '#334155';
        this.ctx.font = '16px Arial';
        this.ctx.textAlign = 'center';
        this.ctx.fillText(
            'OffscreenCanvas 不支持 - 使用降级模式', 
            this.viewportWidth / 2, 
            this.viewportHeight / 2
        );
        this.ctx.fillText(
            '(数据正在 Worker 中处理)', 
            this.viewportWidth / 2, 
            this.viewportHeight / 2 + 30
        );
        this.ctx.textAlign = 'left';
    }

    /**
     * 更新视口
     */
    updateViewport() {
        if (!this.worker) return;
        
        this.worker.postMessage({
            type: 'updateViewport',
            data: {
                scrollTop: this.scrollTop,
                scrollLeft: this.scrollLeft,
                width: this.viewportWidth,
                height: this.viewportHeight
            }
        });
    }

    /**
     * 处理滚轮事件
     */
    handleWheel(e) {
        e.preventDefault();
        
        let deltaX = e.deltaX;
        let deltaY = e.deltaY;
        
        // Shift + 滚轮 = 水平滚动
        if (e.shiftKey) {
            deltaX = deltaY;
            deltaY = 0;
        }
        
        this.scroll(deltaX, deltaY);
    }

    /**
     * 滚动
     */
    scroll(deltaX, deltaY) {
        const maxScrollTop = Math.max(0, this.totalHeight - this.viewportHeight);
        const maxScrollLeft = Math.max(0, this.totalWidth - this.viewportWidth);
        
        this.scrollTop = Math.max(0, Math.min(this.scrollTop + deltaY, maxScrollTop));
        this.scrollLeft = Math.max(0, Math.min(this.scrollLeft + deltaX, maxScrollLeft));
        
        this.updateScrollbars();
        this.throttledUpdateViewport();
        this.updateStats();
    }

    /**
     * 更新滚动条
     */
    updateScrollbars() {
        if (!this.totalHeight || !this.totalWidth) return;
        
        const maxScrollTop = Math.max(0, this.totalHeight - this.viewportHeight);
        const maxScrollLeft = Math.max(0, this.totalWidth - this.viewportWidth);
        
        // 垂直滚动条
        if (maxScrollTop > 0) {
            this.vScrollbar.style.display = 'block';
            
            const vRatio = this.viewportHeight / this.totalHeight;
            const vThumbHeight = Math.max(30, this.vScrollbar.clientHeight * vRatio);
            const vScrollRatio = this.scrollTop / maxScrollTop;
            const vThumbTop = vScrollRatio * (this.vScrollbar.clientHeight - vThumbHeight);
            
            this.vThumb.style.height = vThumbHeight + 'px';
            this.vThumb.style.top = vThumbTop + 'px';
        } else {
            this.vScrollbar.style.display = 'none';
        }
        
        // 水平滚动条
        if (maxScrollLeft > 0) {
            this.hScrollbar.style.display = 'block';
            
            const hRatio = this.viewportWidth / this.totalWidth;
            const hThumbWidth = Math.max(30, this.hScrollbar.clientWidth * hRatio);
            const hScrollRatio = this.scrollLeft / maxScrollLeft;
            const hThumbLeft = hScrollRatio * (this.hScrollbar.clientWidth - hThumbWidth);
            
            this.hThumb.style.width = hThumbWidth + 'px';
            this.hThumb.style.left = hThumbLeft + 'px';
        } else {
            this.hScrollbar.style.display = 'none';
        }
    }

    /**
     * 垂直滚动条鼠标按下
     */
    handleVScrollMouseDown(e) {
        e.preventDefault();
        e.stopPropagation();
        this.isDraggingVScroll = true;
        this.dragStartY = e.clientY;
        this.dragStartScrollTop = this.scrollTop;
        this.vThumb.style.background = 'rgba(0, 0, 0, 0.6)';
        document.body.style.cursor = 'ns-resize';
    }

    /**
     * 水平滚动条鼠标按下
     */
    handleHScrollMouseDown(e) {
        e.preventDefault();
        e.stopPropagation();
        this.isDraggingHScroll = true;
        this.dragStartX = e.clientX;
        this.dragStartScrollLeft = this.scrollLeft;
        this.hThumb.style.background = 'rgba(0, 0, 0, 0.6)';
        document.body.style.cursor = 'ew-resize';
    }

    /**
     * 滚动条轨道点击
     */
    handleVScrollbarClick(e) {
        if (e.target === this.vThumb) return;
        
        const rect = this.vScrollbar.getBoundingClientRect();
        const clickY = e.clientY - rect.top;
        const ratio = clickY / rect.height;
        const maxScrollTop = Math.max(0, this.totalHeight - this.viewportHeight);
        
        this.scrollTop = Math.max(0, Math.min(ratio * maxScrollTop, maxScrollTop));
        this.updateScrollbars();
        this.updateViewport();
        this.updateStats();
    }

    handleHScrollbarClick(e) {
        if (e.target === this.hThumb) return;
        
        const rect = this.hScrollbar.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const ratio = clickX / rect.width;
        const maxScrollLeft = Math.max(0, this.totalWidth - this.viewportWidth);
        
        this.scrollLeft = Math.max(0, Math.min(ratio * maxScrollLeft, maxScrollLeft));
        this.updateScrollbars();
        this.updateViewport();
        this.updateStats();
    }

    /**
     * 鼠标移动
     */
    handleMouseMove(e) {
        if (this.isDraggingVScroll) {
            e.preventDefault();
            
            const deltaY = e.clientY - this.dragStartY;
            const scrollbarHeight = this.vScrollbar.clientHeight;
            const thumbHeight = parseFloat(this.vThumb.style.height) || 30;
            const maxScrollTop = Math.max(0, this.totalHeight - this.viewportHeight);
            
            // 计算滚动比例
            const scrollableHeight = scrollbarHeight - thumbHeight;
            if (scrollableHeight > 0) {
                const ratio = deltaY / scrollableHeight;
                this.scrollTop = Math.max(0, Math.min(
                    this.dragStartScrollTop + ratio * maxScrollTop,
                    maxScrollTop
                ));
            }
            
            this.updateScrollbars();
            this.throttledUpdateViewport();
            this.updateStats();
        }
        
        if (this.isDraggingHScroll) {
            e.preventDefault();
            
            const deltaX = e.clientX - this.dragStartX;
            const scrollbarWidth = this.hScrollbar.clientWidth;
            const thumbWidth = parseFloat(this.hThumb.style.width) || 30;
            const maxScrollLeft = Math.max(0, this.totalWidth - this.viewportWidth);
            
            // 计算滚动比例
            const scrollableWidth = scrollbarWidth - thumbWidth;
            if (scrollableWidth > 0) {
                const ratio = deltaX / scrollableWidth;
                this.scrollLeft = Math.max(0, Math.min(
                    this.dragStartScrollLeft + ratio * maxScrollLeft,
                    maxScrollLeft
                ));
            }
            
            this.updateScrollbars();
            this.throttledUpdateViewport();
            this.updateStats();
        }
    }

    /**
     * 鼠标释放
     */
    handleMouseUp() {
        if (this.isDraggingVScroll) {
            this.vThumb.style.background = '';
            document.body.style.cursor = '';
        }
        if (this.isDraggingHScroll) {
            this.hThumb.style.background = '';
            document.body.style.cursor = '';
        }
        
        this.isDraggingVScroll = false;
        this.isDraggingHScroll = false;
    }

    /**
     * 更新统计信息
     */
    updateStats() {
        if (!this.config) return;
        
        document.getElementById('dataSize').textContent = 
            `${this.config.rowCount.toLocaleString()} × ${this.config.colCount}`;
        
        document.getElementById('scrollPos').textContent = 
            `${Math.round(this.scrollTop)}, ${Math.round(this.scrollLeft)}`;
    }

    /**
     * 更新性能统计
     */
    updatePerformanceStats(data) {
        document.getElementById('visibleCells').textContent = 
            data.visibleCells?.toLocaleString() || '0';
        
        document.getElementById('renderTime').textContent = 
            data.renderTime + 'ms';
    }

    /**
     * 更新 FPS
     */
    updateFPS() {
        this.frameCount++;
        const now = performance.now();
        const elapsed = now - this.lastFrameTime;
        
        if (elapsed >= 1000) {
            this.fps = Math.round((this.frameCount * 1000) / elapsed);
            document.getElementById('fps').textContent = this.fps;
            
            this.frameCount = 0;
            this.lastFrameTime = now;
        }
    }

    /**
     * 显示/隐藏加载提示
     */
    showLoading(show) {
        const overlay = document.getElementById('loadingOverlay');
        if (show) {
            overlay.classList.add('active');
        } else {
            overlay.classList.remove('active');
        }
    }

    /**
     * 节流函数
     */
    throttle(func, wait) {
        let timeout = null;
        let previous = 0;
        
        return function(...args) {
            const now = Date.now();
            const remaining = wait - (now - previous);
            
            if (remaining <= 0) {
                if (timeout) {
                    clearTimeout(timeout);
                    timeout = null;
                }
                previous = now;
                func.apply(this, args);
            } else if (!timeout) {
                timeout = setTimeout(() => {
                    previous = Date.now();
                    timeout = null;
                    func.apply(this, args);
                }, remaining);
            }
        };
    }

    /**
     * 更新配置
     */
    updateConfig(config) {
        if (this.worker) {
            this.worker.postMessage({
                type: 'updateConfig',
                data: config
            });
            this.updateViewport();
        }
    }

    /**
     * 销毁
     */
    destroy() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
    }
}

// 创建节流的更新函数
VirtualScrollTable.prototype.throttledUpdateViewport = 
    VirtualScrollTable.prototype.throttle(VirtualScrollTable.prototype.updateViewport, 16);

// 初始化应用
let table = null;
// 等待 DOM 加载完成 后再初始化
document.addEventListener('DOMContentLoaded', () => {
    const container = document.getElementById('tableContainer');
    table = new VirtualScrollTable(container);
    
    // 按钮事件
    document.getElementById('loadSmall').addEventListener('click', () => {
        if (typeof DemoDataGenerator === 'undefined') {
            console.error('DemoDataGenerator 未定义，请确保 demo-data.js 已加载');
            alert('数据生成器未加载，请刷新页面重试');
            return;
        }
        table.loadData(DemoDataGenerator.generateSmall());
    });
    
    document.getElementById('loadMedium').addEventListener('click', () => {
        if (typeof DemoDataGenerator === 'undefined') {
            console.error('DemoDataGenerator 未定义');
            return;
        }
        table.loadData(DemoDataGenerator.generateMedium());
    });
    
    document.getElementById('loadLarge').addEventListener('click', () => {
        if (typeof DemoDataGenerator === 'undefined') {
            console.error('DemoDataGenerator 未定义');
            return;
        }
        table.loadData(DemoDataGenerator.generateLarge());
    });
    
    document.getElementById('loadXLarge').addEventListener('click', () => {
        if (typeof DemoDataGenerator === 'undefined') {
            console.error('DemoDataGenerator 未定义');
            return;
        }
        table.loadData(DemoDataGenerator.generateXLarge());
    });
    
    // 配置选项
    document.getElementById('showGrid').addEventListener('change', (e) => {
        table.updateConfig({ showGrid: e.target.checked });
    });
    
    document.getElementById('bufferSize').addEventListener('change', (e) => {
        table.updateConfig({ bufferSize: parseInt(e.target.value) });
    });
    
    document.getElementById('showStats').addEventListener('change', (e) => {
        const statsPanel = document.getElementById('statsPanel');
        statsPanel.style.display = e.target.checked ? 'grid' : 'none';
    });
    
    // todo 开始渲染位置 默认加载数据集（延迟执行确保所有资源就绪）
    setTimeout(() => {
        if (typeof DemoDataGenerator !== 'undefined') {
            table.loadData(DemoDataGenerator.generateLarge());
        } else {
            console.warn('DemoDataGenerator 未加载，跳过自动加载');
        }
    }, 500);
});

console.log('Main.js 已加载');