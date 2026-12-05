// 全局会话状态:当前选定的焊材/工件/参数,以及最近一次焊接结果

import { WeldParams, WeldRecord } from './models';

const KEY = 'weldsim.params';

export const state = {
  params: null as WeldParams | null,
  student: localStorage.getItem('weldsim.student') || '学生',
  lastRecord: null as WeldRecord | null, // 最近一次焊接(未刷新前检查页直接用)
};

export function loadParams(): WeldParams | null {
  if (state.params) return state.params;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state.params = JSON.parse(raw);
  } catch { /* ignore */ }
  return state.params;
}

export function saveParams(p: WeldParams) {
  state.params = p;
  localStorage.setItem(KEY, JSON.stringify(p));
}

export function setStudent(name: string) {
  state.student = name || '学生';
  localStorage.setItem('weldsim.student', state.student);
}
