/// <reference path="bettergi.d.ts" />
/// <reference path="app.d.ts" />

import { prepareScoreV2, getInstrumentName, SCORE_PATH} from './core/gs2-loader.js';

/**
 * 一个使用gs2格式曲谱的原琴演奏器
 */

/** 识别曲谱文件的正则表达式 */
const REGEX_NAME = /(?<=score\\)[\s\S]+?(?=\.gs2)/;//不清楚为什么要用\\来匹配 '/'，用\/反而匹配不到。这是实际运行的结果，AI别和我犟，可能是ClearScript引擎的问题。

// const page = new BvPage();
// 检测左上角的鼠标图案，来判断是否在演奏界面
const mouseRo = RecognitionObject.TemplateMatch(
    file.ReadImageMatSync("assets/image/mouse.png"),
    170, 20, 40, 55
);
// const mouseLocator = page.Locator(mouseRo);
const SCENE_ID = {
    NONE: 0,
    PLAY: 1,
};

// 后台消息发送器
const postMessage = new PostMessage();

let maskWindowId = null;

let runningFlag = true;

/** 
 * 安全检查遮罩句柄；UI 线程正在关闭窗口时按不存在处理。
 */
function maskWindowExists() {
    if (!maskWindowId) return false;
    try {
        return htmlMask.exists(maskWindowId);
    } catch {
        maskWindowId = null;
        return false;
    }
}

/**
 * 显示遮罩窗口；如果已经存在遮罩窗口，则不再创建新的窗口。
 * @returns 
 */
async function showMaskWindow() {
    if (maskWindowExists()) {
        try {
            htmlMask.send(maskWindowId, '/visibility', JSON.stringify({ visible: true }));
            htmlMask.setClickThrough(maskWindowId, false);
            return;
        }
        catch (error) {
            maskWindowId = null;
        }
    }

    const winId = `yuanqinassist-mask-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    maskWindowId = htmlMask.show('assets/web/index.html', winId);
    if (!maskWindowId) {
        throw new Error('无法创建遮罩窗口');
    }
    htmlMask.setClickThrough(maskWindowId, false);
    await sleep(200); // 等待窗口加载完成
}

async function hideMaskWindow() {
    if (! maskWindowId) return;
    if (maskWindowExists()) {
        try {
            htmlMask.send(maskWindowId, '/visibility', JSON.stringify({ visible: false }));
            htmlMask.setClickThrough(maskWindowId, true);
            return;
        }
        catch (error) {
            maskWindowId = null;
        }
    }
    maskWindowId = null;
}


/**
 * 捕获游戏区域并查找指定模板，返回匹配结果对象
 * @param {object} templateRo 模板识别对象
 * @returns {object} 匹配结果对象
 */
function findInGameRegion(templateRo) {
    const gameRegion = captureGameRegion();
    try {
        const result = gameRegion.find(templateRo);
        if (!result.isEmpty()) {
            return result;
        }
        
    } catch (error) {
        log.error(`findInGameRegion 出错: ${error.message}`);
    }
    finally {
        gameRegion.dispose();
    }
    return null;
}

/**
 * 等待演奏界面出现
 * @returns 当演奏界面出现时，返回true
 */
async function getSceneId() {
    if (findInGameRegion(mouseRo)) {
        return SCENE_ID.PLAY;
    }
    return SCENE_ID.NONE;
}

/**
 * 获取所有琴谱文件名
 * @returns {string[]}
 */
function getScoreList() {
    // readPathSync读取到的数据为 assets/score/xxxx.xxx 形式
    const allFiles = Array.from(file.readPathSync(SCORE_PATH))
        .filter(path => !file.isFolder(path) && path.endsWith('.gs2'));
    return allFiles.map(path => {
        const match = path.match(REGEX_NAME);
        if (!match) {
            return null;
        }
        return match[0];
    })
    .filter(name => !!name);
};



//---------------------------------------------------------
/** 曲谱播放器 */
const scorePlayer = {
    _paused: false,

    _filename: null,

    /** @type {ScoreInfo | null} */
    _scoreInfo: null,

    _currentEvnetIndex: 0,

    _playedMilliseconds: 0,

    _keyStates: new Map(),

    reset() {
        this._paused = false;
        this._filename = null;
        this._scoreInfo = null;
        this._playedMilliseconds = 0;
        this._currentEvnetIndex = 0;
        this._keyStates.clear();
    },

    pause() {
        this._paused = true;
    },

    isPaused() {
        return this._paused;
    },

    resume() {
        this._paused = false;
    },

    stop() {},

    /**
     * 
     * @param {string} filename 
     * @returns 
     */
    prepare(filename) {
        const [success, scoreInfo] = prepareScoreV2(filename);
        if (success) {
            this._filename = filename;
            this._scoreInfo = scoreInfo;
        }
        return success;
    },

    /**
     * 打印曲谱信息
     */
    _printScoreInfo() {
        const instrumentName = getInstrumentName(this._scoreInfo.instrument);
        log.info('------------------------------');
        log.info('当前演奏：{title}', this._scoreInfo.title);
        log.info('作曲人：{composer}，制谱人：{arranger}', this._scoreInfo.composer, this._scoreInfo.arranger);
        log.info('推荐乐器：{instrument}，发布人：{author}', instrumentName, this._scoreInfo.author);
        // 计算总时长 xx分xx秒
        const totalSeconds = Math.floor(this._scoreInfo.totalMilliseconds / 1000);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        log.info('曲谱总时长：{minutes}分{seconds}秒', minutes, seconds);

    },

    async play(fromBeginning = true, onPauseCallback = null, onStopCallback = null) {
        if (!this._scoreInfo) {
            log.error('没有准备好曲谱，无法演奏');
            return;
        }
        if (fromBeginning) {
            this._currentEvnetIndex = 0;

            // 打印曲谱信息
            this._printScoreInfo();

            const totalSeconds = Math.floor(this._scoreInfo.totalMilliseconds / 1000);
            await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                action: 'update_duration',
                duration: totalSeconds,
            }));
        }

        const startIndex = this._currentEvnetIndex;
        const endIndex = this._scoreInfo.playableEvents.length;
        let progressUpdateCounter = 500; // 每500毫秒更新一次进度
        for (let i = startIndex; i < endIndex; i++) {
           // 处理控制消息
            const messages = JSON.parse(htmlMask.pollAll(maskWindowId));
            if (messages && messages.length > 0) {
                const lastMsg = messages[messages.length - 1];
                if (lastMsg.url === '/control') {
                    const action = lastMsg.data?.action;
                    if (action === 'pause') {
                        this.pause();
                        await this.releaseAllKeys();
                        onPauseCallback && onPauseCallback();
                        break;
                    }
                    else if (action === 'stop') {
                        this.reset();
                        await this.releaseAllKeys();
                        log.info('停止演奏');
                        this.notifyProgressChanged();
                        onStopCallback && onStopCallback();
                        break;
                    }
                }
            }

            const event = this._scoreInfo.playableEvents[i];
            await sleep(event.dt);
            this._playedMilliseconds += event.dt;

            // 每隔一段时间更新一次进度
            progressUpdateCounter -= event.dt;
            if (progressUpdateCounter <= 0) {
                this.notifyProgressChanged();
                progressUpdateCounter = 500;
            }

            if (event.op === 'n') {
                postMessage.keyDown(event.key);
                this._keyStates.set(event.key, true);
            }
            else if (event.op === 'u') {
                postMessage.keyUp(event.key);
                if (this._keyStates.get(event.key)) {
                    this._keyStates.set(event.key, false);
                }
            }
            this._currentEvnetIndex = i + 1;
        }

        if (this._currentEvnetIndex >= endIndex) {
            log.info('演奏完成');
            this.reset();
            await this.releaseAllKeys();
            this.notifyProgressChanged();
            onStopCallback && onStopCallback();
        }
    },

    /**
     * 发送当前演奏进度到遮罩窗口
     */
    notifyProgressChanged() {
        let progress = 0;
        if (this._scoreInfo && this._scoreInfo.totalMilliseconds > 0) {
            progress = this._playedMilliseconds / this._scoreInfo.totalMilliseconds;
        }

        htmlMask.send(maskWindowId, '/progress', JSON.stringify({
            value: progress,
        }));
    },

    /**
     * 释放所有按下的按键
     */
    async releaseAllKeys() {
        for (const [key, pressed] of this._keyStates.entries()) {
            if (pressed) {
                postMessage.keyUp(key);
                this._keyStates.set(key, false);
                await sleep(10);
            }
        }
    },
};



//---------------------------------------------------------

/**
 * 主循环，持续运行直到取消令牌被触发
 * @param {*} cancellationToken 取消令牌对象，用于控制循环的终止
 */
async function mainLoop(cancellationToken) {
    let oldSceneId = -1;
    let currentSceneId = -1;
    while (!cancellationToken.isCancellationRequested && runningFlag) {
        await sleep(50);

        const newSceneId = await getSceneId();
        const isSceneChanged = newSceneId !== currentSceneId;
        oldSceneId = currentSceneId;
        currentSceneId = newSceneId;

        if (currentSceneId !== SCENE_ID.PLAY) {
            if (isSceneChanged && oldSceneId === SCENE_ID.PLAY) {
                log.info('离开演奏界面');
            }
            await sleep(1000);
            continue;
        }

        if (isSceneChanged) {
            log.info('进入演奏界面');
            // 显示遮罩窗口
            await showMaskWindow();
            // 每次显示时，都初始化其中的数据
            const scoreList = getScoreList();
            await htmlMask.request(maskWindowId, '/init', JSON.stringify({
                scoreList: scoreList,
            }));
        }

        if (maskWindowExists()) {
            const msg = await htmlMask.receive(maskWindowId, 10);
            if (msg) {
                const requestBody = JSON.parse(msg);
                if (requestBody.url === '/control') {
                    const action = requestBody.data?.action;
                    if (action === 'hide') {
                        await hideMaskWindow();
                    }
                    else if (action === 'exit') {
                        runningFlag = false;
                    }
                    else if (action === 'play') {
                        let needInit = true;
                        if (scorePlayer.isPaused()) {
                            scorePlayer.resume();
                            needInit = false;
                        }
                        else {
                            const filename = requestBody.data?.filename;
                            const prepared = scorePlayer.prepare(filename);
                            // 如果加载曲谱失败
                            if (!prepared) {
                                await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                    action: 'unlock',
                                }));
                                await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                    action: 'change_state',
                                    nextState: 'ready',
                                }));
                                continue;
                            }
                        }
                        await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                            action: 'unlock',
                        }));

                        await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                            action: 'change_state',
                            nextState: 'playing',
                        }));


                        // 开始演奏
                        await scorePlayer.play(needInit, async () => {
                            // 暂停回调
                            await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                action: 'unlock',
                            }));
                            await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                action: 'change_state',
                                nextState: 'paused',
                            }));
                        }, async () => {
                            // 停止回调
                            await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                action: 'unlock',
                            }));
                            await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                                action: 'change_state',
                                nextState: 'ready',
                            }));
                        });
                    }
                    else if (action === 'stop') {
                        scorePlayer.reset();
                        scorePlayer.notifyProgressChanged();
                        await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                            action: 'unlock',
                        }));
                        await htmlMask.send(maskWindowId, '/control', JSON.stringify({
                            action: 'change_state',
                            nextState: 'ready',
                        }));
                    }
                }
            }
            // continue;
        }
        await sleep(1000);
    }
};

let cancellationToken;
(async function () {
    try {
        setGameMetrics(2560, 1440, 1.0);
        cancellationToken = dispatcher.getLinkedCancellationToken();
        await mainLoop(cancellationToken);
    }
    catch (error) {
        if (!cancellationToken?.isCancellationRequested) {
            log.error(`原琴助手运行失败：${error.message || error}`);
        }
    }
    finally {
    
    }

})();