/** 应用全局状态（当前选择的焊材/工件/参数 + 学生姓名），内存态，练习结果落 IndexedDB */
import type { Electrode, WeldParams, Workpiece } from '../types';

const KEY = 'arc-sim-settings-v1';

interface PersistedSettings {
  studentName: string;
  electrodeId: string | null;
  workpieceId: string | null;
  params: WeldParams;
}

const DEFAULT_PARAMS: WeldParams = {
  currentA: 120,
  voltageV: 24,
  travelSpeedMmPerMin: 120,
  travelAngleDeg: 10,
  workAngleDeg: 0,
};

class AppState {
  studentName = '学生';
  electrodeId: string | null = null;
  workpieceId: string | null = null;
  params: WeldParams = { ...DEFAULT_PARAMS };
  /** 最近一次成绩，供检查页读取 */
  lastSessionId: string | null = null;

  load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const s = JSON.parse(raw) as PersistedSettings;
      this.studentName = s.studentName || this.studentName;
      this.electrodeId = s.electrodeId;
      this.workpieceId = s.workpieceId;
      this.params = { ...DEFAULT_PARAMS, ...s.params };
    } catch {
      /* ignore */
    }
  }

  save() {
    const s: PersistedSettings = {
      studentName: this.studentName,
      electrodeId: this.electrodeId,
      workpieceId: this.workpieceId,
      params: this.params,
    };
    localStorage.setItem(KEY, JSON.stringify(s));
  }

  /** 根据焊条直径给出推荐电流初值 */
  applyElectrodeDefaults(e: Electrode) {
    this.electrodeId = e.id;
    const mid = Math.round((e.currentMin + e.currentMax) / 2);
    this.params.currentA = mid;
    this.save();
  }

  selectWorkpiece(w: Workpiece) {
    this.workpieceId = w.id;
    this.save();
  }
}

export const appState = new AppState();
export { DEFAULT_PARAMS };
