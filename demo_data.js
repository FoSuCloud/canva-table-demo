/**
 * 演示数据生成器
 * 用于生成不同规模的测试数据
 */

class DemoDataGenerator {
    /**
     * 生成指定规模的表格数据
     * @param {number} rows - 行数
     * @param {number} cols - 列数
     * @returns {Object} 包含配置和数据获取函数的对象
     */
    static generate(rows, cols) {
        console.log(`开始生成数据: ${rows} 行 × ${cols} 列`);
        const startTime = performance.now();

        // 为了节省内存,不预生成所有数据,而是按需生成
        const config = {
            rowCount: rows,
            colCount: cols,
            rowHeight: 45,
            colWidth: this._generateColWidths(cols),
            headerHeight: 45,
            bufferSize: 5
        };

        // 数据获取函数 - 按需生成（使用纯函数，避免依赖类方法）
        const getData = function(row, col) {
            if (row === -1) {
                // 表头
                if (col === 0) return 'ID';
                return `Column ${col}`;
            }
            
            // 数据单元格
            if (col === 0) {
                return `${row + 1}`;
            }

            // 生成不同类型的数据
            const types = ['number', 'text', 'percentage', 'currency'];
            const type = types[col % types.length];

            switch (type) {
                case 'number':
                    return (Math.random() * 10000).toFixed(0);
                
                case 'text':
                    const words = [
                        'Apple', 'Banana', 'Cherry', 'Date', 'Elderberry',
                        'Fig', 'Grape', 'Honeydew', 'Kiwi', 'Lemon',
                        'Mango', 'Nectarine', 'Orange', 'Papaya', 'Quince'
                    ];
                    const word1 = words[row % words.length];
                    const word2 = words[col % words.length];
                    return `${word1} ${word2}`;
                
                case 'percentage':
                    return (Math.random() * 100).toFixed(2) + '%';
                
                case 'currency':
                    return '$' + (Math.random() * 10000).toFixed(2);
                
                default:
                    return `R${row}C${col}`;
            }
        };

        const endTime = performance.now();
        console.log(`数据配置生成完成,耗时: ${(endTime - startTime).toFixed(2)}ms`);

        return { config, getData };
    }

    /**
     * 生成列宽数组
     */
    static _generateColWidths(colCount) {
        const widths = [];
        for (let i = 0; i < colCount; i++) {
            // 第一列稍宽(用于序号),其他列随机宽度
            if (i === 0) {
                widths.push(80);
            } else {
                widths.push(100 + Math.random() * 50);
            }
        }
        return widths;
    }

    /**
     * 生成小数据集 (1K × 20)
     */
    static generateSmall() {
        return this.generate(1000, 20);
    }

    /**
     * 生成中数据集 (50K × 50)
     */
    static generateMedium() {
        return this.generate(50000, 50);
    }

    /**
     * 生成大数据集 (100K × 100)
     */
    static generateLarge() {
        return this.generate(100000, 100);
    }

    /**
     * 生成超大数据集 (1M × 100)
     */
    static generateXLarge() {
        return this.generate(1000000, 100);
    }
}

// 导出到全局作用域
window.DemoDataGenerator = DemoDataGenerator;

// 加载确认
console.log('DemoDataGenerator 已加载并挂载到 window 对象'); + (Math.random() * 10000).toFixed(2);
