// 印刷画面の共通の枠（確認事項「印刷の画面遷移の統一」「「帳票の印刷」画面の構成について」）
//   開いたときは「出力先」を表示し、出力先を選んですぐに印刷できるようにする。基本条件（期間・区分・印刷する明細など）も出力先と同じ画面に置く。
//   変更することの少ない詳細設定は「詳細設定」のタブに分け、必要なときだけ切り替えて変更する。
//   設定内容を確かめるまとめの画面（旧 3. 印刷／プレビュー）は置かない。仕上がりは［プレビュー］で確かめる。
//   Excel 出力・CSV 出力・PDF 出力は個別のボタンを置かず、出力先で選ぶ（プリンター／PDF／Excel／CSV）。
//   帳票選択はこの画面に入れない。印刷する帳票は、印刷画面を開く前（「印刷 ▾」の一覧や帳票の印刷の一覧）で決めておく。

import { useState } from 'react';
import type { ReactNode } from 'react';
import { Notice, btn, card, lbl } from './ui';

export type OutKind = 'print' | 'pdf' | 'excel' | 'csv';
/** 出力先は名前だけで分かるので説明文は出さない（確認メモ #462：スクロールせずに見える高さにする） */
export const OUT_DESTS: { kind: OutKind; label: string; action: string }[] = [
  { kind: 'print', label: 'プリンター', action: '印刷' },
  { kind: 'pdf', label: 'PDF', action: 'PDFで保存' },
  { kind: 'excel', label: 'Excel', action: 'Excelで保存' },
  { kind: 'csv', label: 'CSV', action: 'CSVで保存' },
];
/** タブの名前（出力先が先） */
export const PRINT_TAB_LABELS = ['出力先', '詳細設定'] as const;
/** 詳細設定の横に置くタブ（収支分析表の［設定・編集］など。確認メモ #465） */
export interface ExtraTab { label: string; summary?: string; node: ReactNode }
export const destOf = (k: OutKind) => OUT_DESTS.find((d) => d.kind === k) ?? OUT_DESTS[0];

export interface PrintStepsProps {
  accent: string;
  /** 基本条件（期間・区分・印刷する明細など）。出力先のタブに、出力先の下に置く */
  basic?: ReactNode;
  /** 詳細設定のタブの中身。省略したときはタブを出さず、出力先と基本条件だけの画面にする */
  detail?: ReactNode;
  /** 詳細設定のタブの下に出す短い要約 */
  detailSummary?: string;
  dest: OutKind;
  onDest: (k: OutKind) => void;
  /** 選べる出力先（省略時はプリンター／PDF／Excel／CSV） */
  dests?: OutKind[];
  /** 出力先の下に出す補足 */
  destNote?: ReactNode;
  onPreview?: () => void;
  onRun: () => void;
  onClose?: () => void;
  /** 出力できない理由（帳票が選ばれていない など）。あるとプレビュー・実行を押せない */
  blocked?: string;
  /** 詳細設定の横に置くタブ */
  extraTab?: ExtraTab;
  /** 開いているタブを親が持つとき（別紙：帳票を選び直しても同じタブを開く） */
  tab?: string;
  onTab?: (tab: string) => void;
}

export function PrintSteps({ accent, basic, detail, dest, onDest, dests, destNote, onPreview, onRun, onClose, blocked, extraTab, tab: tabProp, onTab }: PrintStepsProps) {
  const [ownTab, setOwnTab] = useState<string>('出力先');
  const tab = tabProp ?? ownTab;
  const setTab = (t: string) => { setOwnTab(t); onTab?.(t); };
  const list = dests ? OUT_DESTS.filter((d) => dests.includes(d.kind)) : OUT_DESTS;
  const cur = list.find((d) => d.kind === dest) ?? list[0];
  const labels: string[] = [...PRINT_TAB_LABELS.filter((l) => l !== '詳細設定' || detail), ...(extraTab ? [extraTab.label] : [])];
  const showTab = labels.includes(tab) ? tab : '出力先';
  return (
    <div data-print-steps style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      {/* 出力先と詳細設定（と設定・編集）のタブ。詳細設定も設定・編集もないときはタブを出さない */}
      {(detail || extraTab) && (
        <div role="tablist" aria-label="印刷の設定" style={{ display: 'flex', gap: 0, padding: '12px 18px 0', borderBottom: '1px solid #e8edf2' }}>
          {labels.map((label) => {
            const on = label === showTab;
            return (
              <button key={label} type="button" role="tab" aria-selected={on} data-print-tab={label} onClick={() => setTab(label)} style={{ flex: '0 1 260px', minWidth: 0, textAlign: 'left', padding: '8px 14px 9px', border: 'none', borderBottom: '3px solid ' + (on ? accent : 'transparent'), marginBottom: -1, background: 'transparent', cursor: 'pointer', fontFamily: 'inherit' }}>
                {/* タブの下に選んだ出力先・印刷項目数は出さない（確認メモ #466） */}
                <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: on ? '#22303c' : '#5b6773', whiteSpace: 'nowrap' }}>{label}</span>
              </button>
            );
          })}
        </div>
      )}

      <div style={{ padding: '12px 18px 4px', display: 'grid', gap: 12 }}>
        {showTab === '出力先' && (
          <div data-print-dest-tab style={{ display: 'grid', gap: 14 }}>
            <div style={{ display: 'grid', gap: 6 }}>
              {/* タブの名前が「出力先」のときは見出しを重ねて出さない */}
              {!detail && !extraTab && <span style={lbl}>出力先</span>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 8 }}>
                {list.map((d) => {
                  const on = cur.kind === d.kind;
                  return (
                    <label key={d.kind} data-print-dest={d.kind} style={{ ...card, padding: '7px 12px', cursor: 'pointer', borderColor: on ? accent : '#e2e8ee', background: on ? '#f6f9fc' : '#fff', display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input type="radio" checked={on} onChange={() => onDest(d.kind)} style={{ margin: 0 }} />
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{d.label}</span>
                    </label>
                  );
                })}
              </div>
              {destNote}
            </div>
            {basic}
            {blocked && <Notice tone="warn">{blocked}</Notice>}
          </div>
        )}
        {showTab === '詳細設定' && detail}
        {extraTab && showTab === extraTab.label && extraTab.node}
      </div>

      {/* ボタンは画面の下に固定し、スクロールしなくても［印刷］を押せるようにする。
          ページで開くときは、親が --print-foot-bottom（確認バーの高さ）と --print-foot-radius（カードの角）を渡す。モーダルでは下端にそろえる */}
      <div data-print-foot style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 18px 14px', flexWrap: 'wrap', position: 'sticky', bottom: 'var(--print-foot-bottom, 0px)', zIndex: 2, background: '#fff', borderTop: '1px solid #e8edf2', borderRadius: 'var(--print-foot-radius, 0)' }}>
        {onClose && <button type="button" onClick={onClose} style={btn()}>キャンセル</button>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }} title={blocked}>
          {onPreview && <button type="button" className="btn-outline" data-print-preview disabled={!!blocked} onClick={onPreview} style={{ ...btn(accent), opacity: blocked ? 0.5 : 1 }}>プレビュー</button>}
          <button type="button" className="submit-btn" data-print-run={cur.kind} disabled={!!blocked} onClick={onRun} style={{ ...btn(accent, true), opacity: blocked ? 0.5 : 1 }}>{cur.action}</button>
        </span>
      </div>
    </div>
  );
}
