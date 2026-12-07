import { uid, workpieceStore } from '../data/db';
import type { GrooveType, Workpiece } from '../types';
import { clear, h, toast } from './dom';
import { appState } from './state';

const GROOVES: GrooveType[] = ['I', 'V', 'Y', 'U'];

export async function renderWorkpiecesPage(root: HTMLElement): Promise<void> {
  clear(root);
  const list = await workpieceStore.list();

  root.append(
    h('div', { class: 'page-head' },
      h('h1', {}, '工件管理'),
      h('p', {}, '按板厚与坡口形式建立试板；8 块预置试板覆盖薄板烧穿到厚板未熔合的训练场景。'),
    ),
  );

  const formCard = h('div', { class: 'card' }, h('h2', {}, '新增 / 编辑工件'));
  const name = h('input', { value: '', placeholder: '如 8mm V 形坡口板' }) as HTMLInputElement;
  const material = h('input', { value: 'Q235' }) as HTMLInputElement;
  const thick = h('input', { type: 'number', value: '8', min: '1', max: '40', step: '0.5' }) as HTMLInputElement;
  const len = h('input', { type: 'number', value: '200', min: '50', max: '500' }) as HTMLInputElement;
  const wid = h('input', { type: 'number', value: '100', min: '40', max: '300' }) as HTMLInputElement;
  const groove = h('select', {}, ...GROOVES.map((g) => h('option', { value: g }, `${g} 形`))) as HTMLSelectElement;
  const gAngle = h('input', { type: 'number', value: '60', min: '0', max: '90' }) as HTMLInputElement;
  const rootFace = h('input', { type: 'number', value: '2', min: '0', max: '20', step: '0.5' }) as HTMLInputElement;
  const rootGap = h('input', { type: 'number', value: '2', min: '0', max: '8', step: '0.5' }) as HTMLInputElement;
  let editingId: string | null = null;

  groove.addEventListener('change', () => {
    if (groove.value === 'I') gAngle.value = '0';
    else if (groove.value === 'U') gAngle.value = '30';
    else gAngle.value = '60';
  });

  formCard.append(
    h('div', { class: 'form-grid' },
      h('label', { class: 'field' }, h('span', {}, '工件名称'), name),
      h('label', { class: 'field' }, h('span', {}, '材质'), material),
      h('label', { class: 'field' }, h('span', {}, '板厚 mm'), thick),
      h('label', { class: 'field' }, h('span', {}, '板长 mm（焊接方向）'), len),
      h('label', { class: 'field' }, h('span', {}, '板宽 mm'), wid),
      h('label', { class: 'field' }, h('span', {}, '坡口形式'), groove),
      h('label', { class: 'field' }, h('span', {}, '坡口角度 °'), gAngle),
      h('label', { class: 'field' }, h('span', {}, '钝边 mm'), rootFace),
      h('label', { class: 'field' }, h('span', {}, '根部间隙 mm'), rootGap),
    ),
    h('button', {
      class: 'btn primary',
      onclick: async () => {
        const thicknessMm = Number(thick.value);
        const lengthMm = Number(len.value);
        const widthMm = Number(wid.value);
        if (!name.value.trim() || !thicknessMm || !lengthMm || !widthMm) {
          toast('请完整填写工件尺寸');
          return;
        }
        const rec: Workpiece = {
          id: editingId ?? uid('w'),
          name: name.value.trim(),
          material: material.value.trim() || 'Q235',
          thicknessMm,
          lengthMm,
          widthMm,
          groove: groove.value as GrooveType,
          grooveAngleDeg: Number(gAngle.value),
          rootFaceMm: Number(rootFace.value),
          rootGapMm: Number(rootGap.value),
        };
        await workpieceStore.save(rec);
        toast(editingId ? '工件已更新' : '工件已建立');
        renderWorkpiecesPage(root);
      },
    }, '保存工件'),
  );

  const tableCard = h('div', { class: 'card' }, h('h2', {}, `试板库（${list.length} 块，含 8 块预置测试板）`));
  tableCard.append(
    h('table', {},
      h('thead', {}, h('tr', {},
        h('th', {}, '名称'), h('th', {}, '材质'), h('th', {}, '板厚 mm'),
        h('th', {}, '尺寸 mm'), h('th', {}, '坡口'), h('th', {}, '钝边/间隙'),
        h('th', {}, '状态'), h('th', {}, '操作'),
      )),
      h('tbody', {}, ...list.map((w) =>
        h('tr', {},
          h('td', {}, w.name),
          h('td', {}, w.material),
          h('td', {}, String(w.thicknessMm)),
          h('td', { class: 'muted' }, `${w.lengthMm}×${w.widthMm}`),
          h('td', {}, h('span', { class: 'tag' }, `${w.groove} 形 ${w.grooveAngleDeg}°`)),
          h('td', { class: 'muted' }, `${w.rootFaceMm} / ${w.rootGapMm}`),
          h('td', {}, w.builtin ? h('span', { class: 'tag' }, '内置') : h('span', { class: 'tag good' }, '自定义')),
          h('td', {}, h('div', { class: 'row' },
            h('button', {
              class: 'btn small primary',
              onclick: () => { appState.selectWorkpiece(w); toast(`已选择：${w.name}，可进入参数页`); },
            }, appState.workpieceId === w.id ? '✓ 当前选用' : '选用'),
            h('button', {
              class: 'btn small',
              onclick: () => {
                editingId = w.id;
                name.value = w.name; material.value = w.material;
                thick.value = String(w.thicknessMm); len.value = String(w.lengthMm);
                wid.value = String(w.widthMm); groove.value = w.groove;
                gAngle.value = String(w.grooveAngleDeg);
                rootFace.value = String(w.rootFaceMm); rootGap.value = String(w.rootGapMm);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              },
            }, '编辑'),
            !w.builtin && h('button', {
              class: 'btn small danger',
              onclick: async () => {
                if (appState.workpieceId === w.id) appState.workpieceId = null;
                await workpieceStore.remove(w.id);
                toast('已删除');
                renderWorkpiecesPage(root);
              },
            }, '删除'),
          )),
        ),
      )),
    ),
  );
  root.append(formCard, tableCard);
}
