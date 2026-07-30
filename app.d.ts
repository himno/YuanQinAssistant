/// <reference path="./bettergi.d.ts" />

/**
 * 轨道事件
 */
export interface TrackEvent {
    /** delta time */
    dt: number;
    /** 指令：n-按下音符，u-松开音符，s-改变速度（MicroTempo） */
    command: 'n' | 'u' | 's';
    /** 指令的值，对与n和u，表示音符的编码，对于s，表示一个四分音符对应的微秒数（MicroTempo） */
    value: number;
}

/**
 * 可播放事件
 */
export interface PlayableEvent {
    /** delta time */
    dt: number;
    /** 指令：n-按下音符，u-松开音符 */
    op: 'n' | 'u';
    /** 按键名 */
    key: string;
}

/**
 * 曲谱信息
 */
export interface ScoreInfo {
    /** 乐器编号 */
    instrument: number;
    /** 每个四分音符的tick数 */
    division: number;
    /** 标题 */
    title: string;
    /** 曲谱文件的作者 */
    author: string;
    /** 作曲者 */
    composer: string;
    /** 制谱者（通常指扒谱的人） */
    arranger: string;
    /** 音符轨道 */
    tracks: TrackEvent[][];
    /** 曲谱总时长（毫秒） */
    totalMilliseconds: number;
    /** 可播放事件序列 */
    playableEvents: PlayableEvent[];
}
