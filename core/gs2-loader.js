/// <reference path="../bettergi.d.ts" />
/// <reference path="../app.d.ts" />

const SCORE_PATH = 'assets/score/';

const NOTE2KEY_MAPPERS = {
    'DEFAULT': new Map([
        [72, 'q'], [74, 'w'], [76, 'e'], [77, 'r'], [79, 't'], [81, 'y'], [83, 'u'],
        [60, 'a'], [62, 's'], [64, 'd'], [65, 'f'], [67, 'g'], [69, 'h'], [71, 'j'],
        [48, 'z'], [50, 'x'], [52, 'c'], [53, 'v'], [55, 'b'], [57, 'n'], [59, 'm'],
    ]),
    // 圆号
    'HORN': new Map([
        [72, 'q'], [74, 'w'], [76, 'e'], [77, 'r'], [79, 't'], [81, 'y'], [83, 'u'],
        [60, 'a'], [62, 's'], [64, 'd'], [65, 'f'], [67, 'g'], [69, 'h'], [71, 'j'],
    ]),
    // 老旧的诗琴
    'VINTAGE_LYRE': new Map([
        [72, 'q'], [73, 'w'], [75, 'e'], [77, 'r'], [79, 't'], [80, 'y'], [82, 'u'],
        [60, 'a'], [62, 's'], [63, 'd'], [65, 'f'], [67, 'g'], [69, 'h'], [70, 'j'],
        [48, 'z'], [50, 'x'], [51, 'c'], [53, 'v'], [55, 'b'], [57, 'n'], [58, 'm'],
    ]),
};

const instrumentNames = ["风物之诗琴", "老旧的诗琴", "镜花之琴", "盛世豪鼓", "绮筵之鼓", "晚风圆号", "余音", "悠可琴", "跃律琴", "聚聚鼓", "谐律键琴"];


/**
 * 获取乐器编号对应的乐器名称
 * @param {number} instrumentCode 乐器代码
 * @returns {string} 乐器名称
 */
function getInstrumentName(instrumentCode) {
    return instrumentNames[instrumentCode] || "未知乐器";
}

/**
 * 获取按键映射表
 * @param {number} instrumentCode 乐器代码
 * @returns {Map<number, string>} 按键映射表
 */
function getInstrumentMapper(instrumentCode) {
    switch (instrumentCode) {
        case 0: // 风物之诗琴
        case 2: // 镜花之琴
        case 8: // 跃律琴
        case 10: // 谐律键琴
            return NOTE2KEY_MAPPERS.DEFAULT;
        case 1: // 老旧的诗琴
            return NOTE2KEY_MAPPERS.VINTAGE_LYRE;
        case 3: // 盛世豪鼓
        case 4: // 绮筵之鼓
        case 9: // 聚聚鼓
            return NOTE2KEY_MAPPERS.DEFAULT;
        case 5: // 晚风圆号
            return NOTE2KEY_MAPPERS.HORN;
        case 6: // 余音
        case 7: // 悠可琴
            return NOTE2KEY_MAPPERS.DEFAULT;
        default:
            return NOTE2KEY_MAPPERS.DEFAULT;
    }
}


/**
 * 将音符编码转换为按键
 * @param {number} noteCode 60表示C4音符
 * @param {Map<number, string>} mappper 按键映射表
 * @returns {string | undefined}
 */
function convertNote2Key(noteCode, mappper) {
    if (mappper.has(noteCode)) {
        return mappper.get(noteCode);
    }
    return undefined;
}


/**
 * 补全完整路径（相对路径）
 * @param {string} filename 
 * @returns 
 */
function buildFullpath(filename) {
    return SCORE_PATH + filename + '.gs2';
};




/** 当前琴谱文件名（不包含扩展名）
 *  @type {string | null}
 */
let currentScoreFilename = null;
/**
 * 当前加载的琴谱信息
 * @type {ScoreInfo | null}
 */
let currentScoreInfo = null;

/** 事件源 */
const eventSource = {
    indices: [],    // 各轨道当前索引
    deltas: [],     // 各轨道剩余delta time
    division: 480,  // 一个四分音符的tick数

    /**
     * 初始化事件源
     * @param {ScoreInfo} scoreInfo 
     */
    init(scoreInfo) {
        this.division = scoreInfo.division;
        this.indices = new Array(scoreInfo.tracks.length).fill(0);
        this.deltas = scoreInfo.tracks.map(track => track.length > 0 ? track[0].dt : Number.MAX_SAFE_INTEGER);
    },
    
    /**
     * 开始依次将轨道事件发射到接收器
     * @param {ScoreInfo} scoreInfo 
     * @param {*} receiver 接收器
     * @param {*} converter 转换器
     */
    produce(scoreInfo, receiver, converter) {
        while(true) {
            // 选择delta time最小的轨道
            let targetTrackIndex = -1;
            let minDelta = Number.MAX_SAFE_INTEGER;
            for (let i = 0; i < this.deltas.length; i++) {
                if (this.indices[i] >= scoreInfo.tracks[i].length) {
                    continue;
                }
                const dt = this.deltas[i];
                if (dt < minDelta) {
                    targetTrackIndex = i;
                    minDelta = dt;
                }
            }

            // 所有轨道都处理完
            if (targetTrackIndex < 0) {
                break;
            }
            // 选定事件
            let targetEvent = scoreInfo.tracks[targetTrackIndex][this.indices[targetTrackIndex]];

            // 将选定轨道的索引往后移动一位，并更新其对应的delta time
            this.indices[targetTrackIndex] += 1;
            if (this.indices[targetTrackIndex] < scoreInfo.tracks[targetTrackIndex].length) {
                this.deltas[targetTrackIndex] = scoreInfo.tracks[targetTrackIndex][this.indices[targetTrackIndex]].dt;
            }
            else {
                this.deltas[targetTrackIndex] = Number.MAX_SAFE_INTEGER;
            }
            // 其他轨道对应的delta time相应减少
            for (let i = 0; i < this.deltas.length; i++) {
                const dt = this.deltas[i];
                if (i !== targetTrackIndex) {
                    this.deltas[i] = Math.max(dt - minDelta, 0);
                }
            }

            // 等待
            if (minDelta > 0) {
                let waitMilliseconds = ((receiver.microtempo * minDelta / this.division) / 1000) | 0;
                receiver.currentMilliseconds += waitMilliseconds;
            }

            // 发送事件到接收器
            receiver.receive(targetEvent, converter);
        }
    },
};

/**
 * 事件接收器
 */
const eventReceiver = {
    microtempo: 50_0000,    // 一个四分音符的微秒数
    currentMilliseconds: 0,    // 当前时间点，单位毫秒
    /** @type {Map<number, string>} */
    mapper: new Map(),    // 按键映射表

    init(instrumentCode) {
        this.microtempo = 50_0000;
        this.currentMilliseconds = 0;
        this.mapper = getInstrumentMapper(instrumentCode);
    },

    /**
     * 接收事件
     * @param {TrackEvent} event 
     * @param {*} converter 
     */
    receive(event, converter) {
        let k;
        switch (event.command) {
            case 's': // 改变microtempo
                this.microtempo = event.value;
                // log.info('microtempo changed to {microtemp}', this.microtempo);
                break;
            case 'n':   // 按下音符
                k = convertNote2Key(event.value, this.mapper);
                if (k) {
                    converter.obtainKey(k, 1, this.currentMilliseconds);
                }
                break;
            case 'u':   // 松开音符
                k = convertNote2Key(event.value, this.mapper);
                if (k) {
                    converter.obtainKey(k, 0, this.currentMilliseconds);
                }
                break;
            default:
                break;
        }
    },
    
};


const MIN_INTERVAL_BETWEEN_SAME_KEY = 30;    // 同一个按键之间的最小间隔，单位毫秒

/**
 * 事件转换器
 */
const eventConverter = {
    obtainedKeys: [],    // 当前按下的按键列表
    keyEvents: [],    // 转换得到的键事件列表

    init() {
        this.obtainedKeys = [];
        this.keyEvents = [];
    },

    /**
     * 接收一个音符事件的信息
     * @param {string} keyName 按键名称
     * @param {0 | 1} action 0为松开，1为按下
     * @param {number} timestamp 时间点，单位毫秒
     */
    obtainKey(keyName, action, timestamp) {
        if (action === 1) {
            if (!this.obtainedKeys[keyName]) {
                this.obtainedKeys[keyName] = {start: timestamp, end: null, refCount: 1};
            } else {
                this.obtainedKeys[keyName].refCount++;
            }
        } else {
            if (this.obtainedKeys[keyName]) {
                this.obtainedKeys[keyName].refCount--;
                if (this.obtainedKeys[keyName].refCount <= 0) {
                    this.obtainedKeys[keyName].end = timestamp;
                    this.keyEvents.push({
                        key: keyName,
                        start: this.obtainedKeys[keyName].start,
                        end: this.obtainedKeys[keyName].end,
                    });
                    this.obtainedKeys[keyName] = null;
                }
            }
            
        }
    },

    exportKeys() {
        // 将keyEvents按start时间递增排序，如果start时间相同，则按end时间递增排序
        const sortedKeys = this.keyEvents.sort((a, b) => {
            if (a.start === b.start) {
                return a.end - b.end;
            }
            return a.start - b.start;
        });
        
        // 检查相同按键间隔，如果不足则减少前一个事件的end时间
        const lastKeyEventIndex = {};
        sortedKeys.forEach((event, index) => {
            const key = event.key;
            if (lastKeyEventIndex[key] !== undefined) {
                // 有前一个相同key的事件
                const prevIndex = lastKeyEventIndex[key];
                const prevEvent = sortedKeys[prevIndex];
                const interval = event.start - prevEvent.end;
                
                if (interval < MIN_INTERVAL_BETWEEN_SAME_KEY) {
                    // 减少前一个事件的end时间以增加间隔
                    prevEvent.end = event.start - MIN_INTERVAL_BETWEEN_SAME_KEY;
                    if (prevEvent.end < prevEvent.start) {
                        prevEvent.end = prevEvent.start + 1; // 确保事件时长不小于1ms
                    }
                }
            }
            lastKeyEventIndex[key] = index;
        });
        
        // 将sortedKeys转换成事件序列：按时间顺序生成按下(n)和松开(u)事件
        const timeEvents = [];
        sortedKeys.forEach((keyEvent, index) => {
            // 添加按下事件
            timeEvents.push({
                time: keyEvent.start,
                op: 'n',
                key: keyEvent.key,
                sortIndex: index
            });
            // 添加松开事件
            timeEvents.push({
                time: keyEvent.end,
                op: 'u',
                key: keyEvent.key,
                sortIndex: index
            });
        });
        
        // 按时间排序，相同时间时按sortIndex顺序排序
        timeEvents.sort((a, b) => {
            if (a.time === b.time) {
                return a.sortIndex - b.sortIndex;
            }
            return a.time - b.time;
        });
        
        // 转换成事件序列：包含等待时间dt
        const eventSequence = [];
        let currentTime = 0;
        timeEvents.forEach(event => {
            const dt = event.time - currentTime;
            eventSequence.push({
                dt: dt,
                op: event.op,
                key: event.key
            });
            currentTime = event.time;
        });
        
        return eventSequence;
    },
};

/**
 * 准备加载曲谱，如果已经加载过相同的曲谱，则不再重复加载
 * @param {string | null} scoreFilename 
 * @returns 加载成功返回[true, scoreInfo]，否则返回[false, null]
 */
function prepareScoreV2(scoreFilename) {
    if (scoreFilename && scoreFilename !== '') {
        if (scoreFilename !== currentScoreFilename || !currentScoreInfo) {
            currentScoreFilename = scoreFilename;
            log.info(`开始加载曲谱：${scoreFilename}`);
            currentScoreInfo = loadScoreInfo(scoreFilename);
            if (!currentScoreInfo) {
                log.error(`无法加载曲谱文件：${scoreFilename}`);
                return [false, null];
            }
        }
        return [true, currentScoreInfo];
    }
    return [false, null];
};


/**
 * 从指定文件中加载琴谱
 * @param {string} filename 琴谱文件名
 * @returns {ScoreInfo | null} 返回一个ScoreInfo对象
 */
function loadScoreInfo(filename) {
    const filepath = buildFullpath(filename);
    try {
        /** @type {string} */
        const content = file.readTextSync(filepath);
        const lines = content.split(/\r?\n/);
        if (lines[0] !== '!v/2') {
            log.error('错误的文件头！');
            return null;
        }
        /** @type {ScoreInfo} */
        const info = {
            instrument: 0,
            division: 480,
            title: filename,
            author: '未知',
            arranger: '未知',
            composer: '未知',
            tracks: [],
            playableEvents: [],
        };
        const lineReg = /^!(\w+?)\/(.+)$/;
        lines.forEach(line => {
            const match = line.match(lineReg);
            if (match) {
                switch(match[1]) {
                    case 'gi':  // 乐器编号
                        info.instrument = parseInt(match[2]);
                        break;
                    case 'di':      // division
                        info.division = parseInt(match[2]);
                        break;
                    case 'ti':      // title
                        info.title = match[2];
                        break;
                    case 'au':      // author 曲谱发布人
                        info.author = match[2];
                        break;
                    case 'cp':      // composer 作曲人
                        info.composer = match[2];
                        break;
                    case 'ar':      // arranger 制谱人
                        info.arranger = match[2];
                        break;
                    case 'tr':      // 事件轨道
                        info.tracks.push(parseTrackEvents(match[2]));
                        break;
                }
            }
        });

        eventSource.init(info);
        eventReceiver.init(info.instrument);
        eventConverter.init();

        eventSource.produce(info, eventReceiver, eventConverter);
        info.totalMilliseconds = eventReceiver.currentMilliseconds;
        info.playableEvents = eventConverter.exportKeys();

        return info;
    } catch (error) {
        log.error(`加载曲谱文件 ${filename} 时发生错误`, error.toString());
        return null;
    }
};

/**
 * 从文本中解析出轨道事件
 * @param {string} text 事件的字符串
 * @returns {TrackEvent[]}
 */
function parseTrackEvents(text) {
    const regex = /^(\d+)([nus])(\d+)$/;
    return text.split('|')
        .map(t => {
            const match = t.match(regex);
            if (!match) {
                return null;
            }
            const dt = parseInt(match[1]);
            if (isNaN(dt) || dt < 0 || dt > Number.MAX_SAFE_INTEGER) {
                return null;
            }
            return {
                dt,
                command: match[2],
                value: parseInt(match[3]),
            };

        })
        .filter(v => !!v);
};

export { prepareScoreV2, getInstrumentName, SCORE_PATH };