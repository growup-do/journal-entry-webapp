// 内訳グラフの設定・編集（財務分析内訳グラフ 確認メモ #497、経月推移内訳グラフ・経年推移内訳グラフ #499）
//   ページごとに、印刷するグラフ（財務分析内訳グラフは分析項目、推移内訳グラフは科目）を選ぶ。
//   1ページのグラフ数は、財務分析内訳グラフは 9 で固定、推移内訳グラフは詳細設定のグラフ数（3 か 8）。
//   現行の「ボタンを押して1つずつ設定する」方式ではなく、ページの一覧と、そのページの枠を並べて選ぶ。
//   グラフごとに区分を選ぶ。選べるのは起動中の区分と、その下に属する区分すべて（集計区分・入力区分とも。確認メモ #517）。
//   設定は帳票ごとに1つ。決定で確定する。プロトタイプなので画面を読み込み直すと既定に戻る。

import { useState, useSyncExternalStore } from 'react';
import type { CSSProperties } from 'react';
import { ANALYSIS_ITEMS } from '../data';
import { divisionLabel, flattenDivisions, useSession, type Session } from '../store/session';
import { EXPENSE_FUNDS, INCOME_FUNDS } from './ShushiBunsekiSetup';
import { btn, input } from './ui';

export type InnerGraphKind = '財務分析内訳グラフ' | '経月推移内訳グラフ' | '経年推移内訳グラフ';

/** 枠に選べる項目 */
export const innerGraphItems = (kind: InnerGraphKind): string[] =>
  kind === '財務分析内訳グラフ' ? ANALYSIS_ITEMS.map((a) => a.name) : [...INCOME_FUNDS, ...EXPENSE_FUNDS].filter((f) => !f.total && f.depth === 0).map((f) => f.name);

/** 起動中の区分の下に属する区分（起動中の区分そのものは含めない。合算区分は構成する区分） */
export function innerGraphDivisions(s: Session): string[] {
  const merge = (s.merges ?? []).find((m) => m.name === s.division);
  if (merge) return merge.members.filter((x) => x !== s.division);
  const all = flattenDivisions(s.tree);
  const hit = all.find((x) => divisionLabel(x.node) === s.division || x.node.name === s.division)?.node ?? s.tree;
  return flattenDivisions(hit).slice(1).filter((x) => divisionLabel(x.node) !== s.division).map((x) => divisionLabel(x.node));
}

/** グラフの枠：印刷する項目と区分（div が空なら起動中の区分） */
export interface InnerSlot { item: string; div: string }
const MAX = 9;
const fill = (names: string[]): InnerSlot[] => [...names, ...Array(MAX).fill('')].slice(0, MAX).map((item) => ({ item, div: '' }));
const defaults = (kind: InnerGraphKind): InnerSlot[][] => {
  const items = innerGraphItems(kind);
  const per = kind === '財務分析内訳グラフ' ? 9 : 8;
  const pages: InnerSlot[][] = [];
  for (let i = 0; i < items.length && pages.length < 3; i += per) pages.push(fill(items.slice(i, i + per)));
  return pages;
};

/* ---------- 帳票ごとに1つの設定 ---------- */
const store = new Map<InnerGraphKind, InnerSlot[][]>();
const subs = new Set<() => void>();
const getPages = (k: InnerGraphKind) => { if (!store.has(k)) store.set(k, defaults(k)); return store.get(k)!; };
const setPages = (k: InnerGraphKind, p: InnerSlot[][]) => { store.set(k, p); subs.forEach((f) => f()); };
export const useInnerGraphPages = (k: InnerGraphKind) => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => getPages(k));
const clone = (p: InnerSlot[][]) => p.map((x) => x.map((y) => ({ ...y })));

export function InnerGraphSetup({ kind, perPage, accent, toast }: { kind: InnerGraphKind; perPage: number; accent: string; toast: (m: string) => void }) {
  const saved = useInnerGraphPages(kind);
  const s = useSession();
  const divs = innerGraphDivisions(s);
  const [d, setD] = useState<InnerSlot[][]>(() => clone(saved));
  const [sel, setSel] = useState(0);
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const items = innerGraphItems(kind);
  const page = d[sel];
  const used = (p: InnerSlot[]) => p.slice(0, perPage).filter((x) => x.item).length;
  const setSlot = (i: number, v: Partial<InnerSlot>) => setD((x) => x.map((p, k) => (k === sel ? p.map((y, j) => (j === i ? { ...y, ...v } : y)) : p)));
  const move = (dir: -1 | 1) => {
    const to = sel + dir;
    if (to < 0 || to >= d.length) return;
    setD((x) => { const n = [...x]; [n[sel], n[to]] = [n[to], n[sel]]; return n; });
    setSel(to);
  };

  const lbl: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#5b6773' };
  const small = (c = '#5b6773', on = true): CSSProperties => ({ ...btn(c, false, true), opacity: on ? 1 : 0.45 });

  return (
    <div data-inner-graph-setup={kind} style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '180px minmax(0, 1fr)', gap: 12, alignItems: 'start' }}>
        {/* ページの一覧 */}
        <div style={{ display: 'grid', gap: 6 }}>
          <div role="listbox" aria-label="ページ" style={{ border: '1px solid #e2e8ee', borderRadius: 10, overflow: 'hidden', maxHeight: 300, overflowY: 'auto' }}>
            {d.map((p, i) => (
              <button key={i} type="button" role="option" aria-selected={sel === i} data-inner-page={i + 1} onClick={() => setSel(i)}
                style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, padding: '8px 12px', border: 'none', borderBottom: '1px solid #f1f4f6', background: sel === i ? '#eef5f1' : '#fff', boxShadow: sel === i ? `inset 3px 0 0 ${accent}` : undefined, cursor: 'pointer', fontSize: 14, fontWeight: sel === i ? 700 : 500, color: '#22303c', textAlign: 'left' }}>
                <span style={{ flex: 1 }}>{i + 1} ページ</span>
                <span style={{ fontSize: 12, color: '#8290a0', fontVariantNumeric: 'tabular-nums' }}>{used(p)}／{perPage}</span>
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" data-inner-page-add onClick={() => { setD((x) => [...x, fill([])]); setSel(d.length); }} style={small(accent)}>ページ追加</button>
            <button type="button" data-inner-page-del disabled={d.length <= 1} onClick={() => { setD((x) => x.filter((_, k) => k !== sel)); setSel(Math.max(0, sel - 1)); }} style={small('#c0392b', d.length > 1)}>ページ削除</button>
            <button type="button" disabled={sel === 0} onClick={() => move(-1)} style={small('#5b6773', sel > 0)}>上へ移動</button>
            <button type="button" disabled={sel >= d.length - 1} onClick={() => move(1)} style={small('#5b6773', sel < d.length - 1)}>下へ移動</button>
          </div>
        </div>

        {/* 選んだページのグラフの枠 */}
        {page && (
          <div data-inner-slots style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: '10px 12px', display: 'grid', gap: 8, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 14 }}>{sel + 1} ページ</b>
              <span style={{ flex: 1 }} />
              <button type="button" onClick={() => setD((x) => x.map((p, k) => (k === sel ? fill([]) : p)))} style={small()}>すべて空きにする</button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
              {page.slice(0, perPage).map((v, i) => (
                <div key={i} data-inner-slot={i + 1} style={{ display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', alignItems: 'center', gap: '4px 6px', padding: '8px 10px', border: '1px solid #e2e8ee', borderRadius: 8, background: v.item ? '#fff' : '#f7f9fa', minWidth: 0 }}>
                  <span style={{ ...lbl, gridColumn: '1 / -1' }}>グラフ {i + 1}</span>
                  <span style={lbl}>項目</span>
                  <select className="field-input" aria-label={`グラフ ${i + 1} の項目`} title={v.item || undefined} value={v.item} onChange={(e) => setSlot(i, { item: e.target.value })} style={{ ...input, padding: '5px 8px', minWidth: 0 }}>
                    <option value="">（空き）</option>
                    {items.map((o) => <option key={o}>{o}</option>)}
                  </select>
                  <span style={lbl}>区分</span>
                  <select className="field-input" data-inner-div aria-label={`グラフ ${i + 1} の区分`} title={v.div || s.division} disabled={!v.item} value={v.div} onChange={(e) => setSlot(i, { div: e.target.value })} style={{ ...input, padding: '5px 8px', minWidth: 0, opacity: v.item ? 1 : 0.5 }}>
                    <option value="">{s.division}</option>
                    {(v.div && !divs.includes(v.div) ? [v.div, ...divs] : divs).map((o) => <option key={o}>{o}</option>)}
                  </select>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {dirty && <span data-inner-dirty style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: '#fff7e6', color: '#8a5a00' }}>決定で変更内容を確定してください。</span>}
        <button type="button" disabled={!dirty} onClick={() => { setD(clone(saved)); setSel(0); toast('変更を取り消しました'); }} style={{ ...btn(), opacity: dirty ? 1 : 0.45 }}>中止</button>
        <button type="button" className="submit-btn" data-inner-save disabled={!dirty} onClick={() => { setPages(kind, clone(d)); toast(`${kind}のページ設定を保存しました（${d.length} ページ）`); }} style={{ ...btn(accent, true), opacity: dirty ? 1 : 0.45 }}>決定</button>
      </div>
    </div>
  );
}
