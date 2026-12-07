import { electrodeStore, uid } from '../data/db';
import type { Electrode } from '../types';
import { clear, h, toast } from './dom';
import { appState } from './state';

export async function renderElectrodesPage(root: HTMLElement): Promise<void> {
  clear(root);
  const list = await electrodeStore.list();

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '焊材管理'),
      h('p', {}, '录入焊条型号与直径，系统据此校验推荐电流范围；内置数据可改不可删。'),
    ),
  );

  const formCard = h('div', { class: 'card' }, h('h2', {}, '新增 / 编辑焊条'));
  const model = h('input', { value: 'J422', placeholder: '如 J422 / J507' }) as HTMLInputElement;
  const desc = h('input', { value: '钛钙型药皮焊条', placeholder: '牌号说明' }) as HTMLInputElement;
  const dia = h('input', { type: 'number', value: '3.2', min: '1.6', max: '8', step: '0.1' }) as HTMLInputElement;
  const cMin = h('input', { type: 'number', value: '100' }) as HTMLInputElement;
  const cMax = h('input', { type: 'number', value: '140' }) as HTMLInputElement;
  let editingId: string | null = null;

  const grid = h('div', { class: 'form-grid' },
    h('label', { class: 'field' }, h('span', {}, '焊条型号'), model),
    h('label', { class: 'field' }, h('span', {}, '说明'), desc),
    h('label', { class: 'field' }, h('span', {}, '直径 (mm)'), dia),
    h('label', { class: 'field' }, h('span', {}, '推荐电流下限 (A)'), cMin),
    h('label', { class: 'field' }, h('span', {}, '推荐电流上限 (A)'), cMax),
  );
  const saveBtn = h('button', {
    class: 'btn primary',
    onclick: async () => {
      const diameterMm = Number(dia.value);
      const currentMin = Number(cMin.value);
      const currentMax = Number(cMax.value);
      if (!model.value.trim() || !diameterMm || currentMin >= currentMax) {
        toast('请完整填写，且电流下限需小于上限');
        return;
      }
      const rec: Electrode = {
        id: editingId ?? uid('e'),
        model: model.value.trim(),
        description: desc.value.trim(),
        diameterMm,
        currentMin,
        currentMax,
      };
      await electrodeStore.save(rec);
      toast(editingId ? '焊条已更新' : '焊条已录入');
      renderElectrodesPage(root);
    },
  }, '保存焊条');
  formCard.append(grid, h('div', { class: 'row' }, saveBtn));

  const tableCard = h('div', { class: 'card' }, h('h2', {}, `焊条库（${list.length} 条）`));
  const table = h('table', {},
    h('thead', {}, h('tr', {},
      h('th', {}, '型号'), h('th', {}, '说明'), h('th', {}, '直径 mm'),
      h('th', {}, '推荐电流 A'), h('th', {}, '状态'), h('th', {}, '操作'),
    )),
    h('tbody', {}, ...list.map((e) =>
      h('tr', {},
        h('td', {}, e.model),
        h('td', { class: 'muted' }, e.description),
        h('td', {}, e.diameterMm.toFixed(1)),
        h('td', {}, `${e.currentMin} ~ ${e.currentMax}`),
        h('td', {}, e.builtin
          ? h('span', { class: 'tag' }, '内置')
          : h('span', { class: 'tag good' }, '自定义')),
        h('td', {}, h('div', { class: 'row' },
          h('button', {
            class: 'btn small',
            onclick: () => {
              editingId = e.id;
              model.value = e.model;
              desc.value = e.description;
              dia.value = String(e.diameterMm);
              cMin.value = String(e.currentMin);
              cMax.value = String(e.currentMax);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            },
          }, '编辑'),
          !e.builtin && h('button', {
            class: 'btn small danger',
            onclick: async () => {
              if (appState.electrodeId === e.id) appState.electrodeId = null;
              await electrodeStore.remove(e.id);
              toast('已删除');
              renderElectrodesPage(root);
            },
          }, '删除'),
        )),
      ),
    )),
  );
  tableCard.append(table);
  root.append(formCard, tableCard);
}
