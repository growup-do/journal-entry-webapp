// 区分の組織図（既存システムと同じく、階層ごとに列と色を決め、配下の区分を下へ伸ばす。確認メモ #573）
//   ログイン後の「伝票入力区分の選択」と、各種設定「法人・区分」の区分階層で同じ見た目を使う。

import type { CSSProperties, ReactNode } from 'react';
import { divisionLabel, type DivisionNode } from '../store/session';

const LINE = '#b09a9a';
/** 区分の階層ごとの色（既存システムの区分の選択と同じ：法人＝淡い黄、事業区分＝水色、拠点区分＝桃色、サービス区分＝黄緑）。
 *  日記帳などの行に使う区分のカラーとは別。on は選んでいるときの濃い色 */
export const KIND_COLOR: Record<DivisionNode['kind'], { bg: string; bd: string; on: string }> = {
  法人: { bg: '#fffbe0', bd: '#d9cf95', on: '#f3e48a' },
  事業区分: { bg: '#d6effa', bd: '#8fc3da', on: '#8fd0ec' },
  拠点区分: { bg: '#fbdfe6', bd: '#dfa3b3', on: '#f2a5b9' },
  サービス区分: { bg: '#e6f3c8', bd: '#b1c97c', on: '#bfdd7c' },
  小サービス区分: { bg: '#fde8cf', bd: '#dfb684', on: '#f7c78d' },
  合算: { bg: '#ece6f7', bd: '#b7a6d6', on: '#cdbcec' },
};
/** 伝票を入力できる区分か、集計・参照用の親区分か */
/** 種類は区分を追加するときに決め、後から変わらない（配下の有無では切り替えない。確認メモ #69／#70） */
export const kindOf = (n: DivisionNode) => (n.entry ? '入力区分' : '親区分');

/** 凡例（入力区分／親区分） */
export function OrgChartLegend() {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, fontWeight: 500, color: '#5b6773', flexWrap: 'wrap' }}>
      <span><b style={{ padding: '1px 7px', borderRadius: 8, background: '#eaf5ef', color: '#1f7a52', fontSize: 12 }}>入力区分</b>　伝票を入力できる</span>
      <span><b style={{ padding: '1px 7px', borderRadius: 8, background: '#eef2f6', color: '#5b6773', fontSize: 12 }}>親区分</b>　集計・参照用</span>
    </span>
  );
}

interface Props {
  tree: DivisionNode;
  accent: string;
  isSelected: (n: DivisionNode) => boolean;
  onSelect: (n: DivisionNode) => void;
  /** ダブルクリックで確定（区分の選択で使う） */
  onConfirm?: (n: DivisionNode) => void;
  /** 選べる区分か（既定：使用する区分だけ） */
  canSelect?: (n: DivisionNode) => boolean;
  /** カードの右に置く操作（区分階層の設定で「＋ 配下に追加」を出す） */
  action?: (n: DivisionNode) => ReactNode;
  /** カードのツールチップ */
  hint?: string;
  maxHeight?: number | string;
  /** 以前の並べ方の名残（いまは使わない） */
  fit?: boolean;
}

/* ---- 並べ方：既存システムと同じく、階層を左から右への列にし、同じ階層の区分は入力区分でも親区分でも同じ列に縦にそろえる ----
 *  親区分は配下の 1 つ目と同じ行に置き、2 つ目からの配下を下へ伸ばす */
const LEVELS: DivisionNode['kind'][] = ['法人', '事業区分', '拠点区分', 'サービス区分', '小サービス区分', '合算'];
const ROW_H = 54;
const COL_W = 230;
const CONN_W = 28;
interface Placed { n: DivisionNode; col: number; row: number; kids: Placed[] }
/** 区分を行と列に割り付ける（列は階層で決める） */
function layout(tree: DivisionNode) {
  const all: DivisionNode[] = [];
  const walk = (n: DivisionNode) => { all.push(n); (n.children ?? []).forEach(walk); };
  // 法人は列に入れず、組織図の一番上の中央に置く（名称が長くても入りきるように。既存システムと同じ）
  const top = tree.kind === '法人' && (tree.children ?? []).length > 0;
  const tops = top ? tree.children ?? [] : [tree];
  tops.forEach(walk);
  const kinds = LEVELS.filter((k) => all.some((n) => n.kind === k));
  let row = 0;
  const place = (n: DivisionNode): Placed => {
    const at = row;
    const kids = (n.children ?? []).map(place);
    if (!kids.length) row += 1;
    return { n, col: kinds.indexOf(n.kind), row: at, kids };
  };
  const roots = tops.map(place);
  return { corp: top ? tree : null, roots, rows: row, kinds };
}
const chartWidth = (corp: boolean, n: number) => (corp ? CONN_W : 0) + n * COL_W + Math.max(n - 1, 0) * CONN_W;
/** 組織図の横幅の目安（区分の選択の画面の幅を決める） */
export function orgChartWidth(tree: DivisionNode) {
  const { kinds, corp } = layout(tree);
  return chartWidth(!!corp, kinds.length) + 40;
}

export function DivisionOrgChart({ tree, accent, isSelected, onSelect, onConfirm, canSelect = (n) => n.use !== false, action, hint, maxHeight = '54vh' }: Props) {
  const card = (n: DivisionNode) => {
    const selectable = canSelect(n);
    const k = kindOf(n);
    const on = isSelected(n);
    const off = n.use === false;
    const isEntry = k === '入力区分';
    // 色は階層ごとに決める（確認メモ #573）。選んでいる区分は同じ色の濃い色にし、枠で囲む
    const kc = KIND_COLOR[n.kind];
    const base: CSSProperties = { border: `1px ${off ? 'dashed' : 'solid'} ${on ? accent : off ? '#cfd8e0' : kc.bd}`, background: off && !on ? '#f6f8fa' : on ? kc.on : kc.bg, color: off && !on ? '#9aa5b1' : '#22303c', boxShadow: on ? `0 0 0 2px ${accent}` : 'none' };
    const act = action?.(n);
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0 }}>
        <button
          type="button"
          data-division={divisionLabel(n)}
          data-division-kind={k}
          disabled={!selectable}
          aria-pressed={on}
          onClick={() => onSelect(n)}
          onDoubleClick={onConfirm ? () => onConfirm(n) : undefined}
          title={selectable ? [divisionLabel(n), hint].filter(Boolean).join('\n') : 'この区分は使用しない設定です'}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, height: ROW_H - 10, padding: '4px 10px', borderRadius: 10, textAlign: 'left', fontFamily: 'inherit', cursor: selectable ? 'pointer' : 'not-allowed', ...base }}
        >
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'flex', columnGap: 8, fontSize: 12, fontWeight: 700, color: off && !on ? '#9aa5b1' : '#5b6773', lineHeight: 1.3, whiteSpace: 'nowrap' }}><span>{n.kind}</span>{n.code && <span style={{ fontVariantNumeric: 'tabular-nums' }}>{n.code}</span>}</span>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.name}</span>
          </span>
          {(off || isEntry) && <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: off ? '#eef2f6' : '#fff', color: off ? '#7a8794' : '#1f7a52' }}>{off ? '非使用' : '入力区分'}</span>}
        </button>
        {act}
      </div>
    );
  };
  const { corp, roots, rows, kinds } = layout(tree);
  // 列：区分の列と罫線の列を交互に置く。法人を上に置くときは、一番左に法人から各事業区分へつなぐ罫線の列を足す
  const L = corp ? 1 : 0;
  const colOf = (c: number) => L + 2 * c + 1;
  const cols = [...(corp ? [`${CONN_W}px`] : []), ...kinds.flatMap((_, i) => (i ? [`${CONN_W}px`, `minmax(${COL_W}px, 1fr)`] : [`minmax(${COL_W}px, 1fr)`]))].join(' ');
  const line = '1.5px solid ' + LINE;
  const mid = ROW_H / 2;
  /** 縦の罫線と、そこから配下の各行へ出す横の罫線 */
  const branch = (list: Placed[], from: number) => (
    <>
      <span style={{ position: 'absolute', left: '50%', top: from, height: Math.max((list[list.length - 1].row - list[0].row) * ROW_H + mid - from, 0), borderLeft: line }} />
      {list.map((q) => <span key={q.n.id} style={{ position: 'absolute', left: '50%', right: 0, top: (q.row - list[0].row) * ROW_H + mid, borderTop: line }} />)}
    </>
  );
  const items: ReactNode[] = [];
  const visit = (p: Placed) => {
    items.push(<div key={p.n.id} style={{ gridColumn: colOf(p.col), gridRow: p.row + 2, display: 'flex', alignItems: 'center', minWidth: 0, position: 'relative', zIndex: 1 }}>{card(p.n)}</div>);
    if (!p.kids.length) return;
    const last = p.kids[p.kids.length - 1];
    items.push(
      <div key={p.n.id + ':conn'} aria-hidden style={{ gridColumn: colOf(p.col) + 1, gridRow: `${p.row + 2} / span ${last.row - p.row + 1}`, position: 'relative' }}>
        <span style={{ position: 'absolute', left: 0, width: '50%', top: mid, borderTop: line }} />
        {branch(p.kids, mid)}
      </div>,
    );
    // 途中の階層がない区分は、間の列に横の線を通す
    p.kids.forEach((q) => {
      const from = colOf(p.col) + 2; const to = colOf(q.col);
      if (to > from) items.push(<div key={q.n.id + ':pass'} aria-hidden style={{ gridColumn: `${from} / ${to}`, gridRow: q.row + 2, display: 'flex', alignItems: 'center' }}><span style={{ flex: 1, borderTop: line }} /></div>);
      visit(q);
    });
  };
  roots.forEach(visit);
  const width = chartWidth(!!corp, kinds.length);
  return (
    <div data-org-chart style={{ border: '1px solid #e2e8ee', borderRadius: 12, padding: '12px 16px 16px', maxHeight, overflow: 'auto', background: '#fbfcfd' }}>
      {/* 法人は一番上の中央に、名称を省略せずに出す。左端から罫線を下ろして各事業区分へつなぐ（既存システムと同じ） */}
      {corp && (
        <div style={{ display: 'grid', gridTemplateColumns: `${CONN_W / 2}px 1fr auto 1fr`, minWidth: width, height: ROW_H }}>
          <span aria-hidden style={{ gridColumn: 2, marginTop: mid, borderTop: line, borderLeft: line, height: mid }} />
          <div data-org-corp style={{ gridColumn: 3, minWidth: COL_W, display: 'flex', alignItems: 'center' }}>{card(corp)}</div>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: cols, gridTemplateRows: `auto repeat(${rows}, ${ROW_H}px)`, minWidth: width, position: 'relative' }}>
        {corp && <div aria-hidden style={{ gridColumn: 1, gridRow: 1, position: 'relative' }}><span style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, borderLeft: line }} /></div>}
        {corp && <div aria-hidden style={{ gridColumn: 1, gridRow: `2 / span ${rows}`, position: 'relative' }}>{branch(roots, 0)}</div>}
        {/* 列の見出し（階層の名前） */}
        {kinds.map((k, i) => <div key={k} data-org-col={k} style={{ gridColumn: colOf(i), gridRow: 1, fontSize: 12, fontWeight: 700, color: '#5b6773', padding: '4px 2px', whiteSpace: 'nowrap', textAlign: 'center' }}>{k}</div>)}
        {/* 区分の行は見出しの下（2行目）から */}
        {items}
      </div>
    </div>
  );
}
