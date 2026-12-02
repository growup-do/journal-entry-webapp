// 補助簿（明細表）の黄色の科目・項目（科目マスターの「伝票を印刷時に明細として指定」）：明細にする伝票を選ぶ（確認メモ #526）
//   明細表内に印刷する金額は必ず「伝票を選択」なので、詳細設定ではなく 設定・編集 タブで伝票を選ぶ。
//   選んだ伝票は科目・項目ごとに覚える。保存で確定する。プロトタイプなので画面を読み込み直すと消える。

import { useState, useSyncExternalStore } from 'react';
import { ACCOUNTS } from '../data';
import { getVouchers, useVouchers, type Voucher } from '../store/journalStore';
import type { TableData } from './PrintCenter';
import { TD, TH } from './ReportShell';
import { btn, yen } from './ui';

/** 項目（'#' を付けて登録した黄色）は配下の科目すべて、科目はその科目 */
const accountsOf = (name: string) => ACCOUNTS.find((g) => g.group === name)?.items ?? [name];
const hits = (name: string, v: Voucher) => { const acc = accountsOf(name); return acc.includes(v.kari) || acc.includes(v.kashi); };
const other = (name: string, v: Voucher) => (accountsOf(name).includes(v.kari) ? v.kashi : v.kari);

/* ---------- 科目・項目ごとに選んだ伝票 ---------- */
const store = new Map<string, number[]>();
const subs = new Set<() => void>();
const EMPTY: number[] = [];
const getPicks = (name: string) => store.get(name) ?? EMPTY;
const setPicks = (name: string, ids: number[]) => { store.set(name, ids); subs.forEach((f) => f()); };
const usePicks = (name: string) => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => getPicks(name));

/** 印刷する表：選んだ伝票だけ */
export function subPickTable(name: string): TableData {
  const ids = getPicks(name);
  return { header: ['日付', '伝票No', '相手科目', '摘要', '金額'], rows: getVouchers().filter((v) => ids.includes(v.id)).map((v) => [v.date, v.no, other(name, v), v.tekiyo, v.amount]) };
}
export const subPickCount = (name: string) => getPicks(name).length;

export function SubLedgerPick({ name, accent, toast }: { name: string; accent: string; toast: (m: string) => void }) {
  const saved = usePicks(name);
  const list = useVouchers().filter((v) => hits(name, v));
  const [sel, setSel] = useState<number[]>(() => [...saved]);
  const dirty = JSON.stringify([...sel].sort()) !== JSON.stringify([...saved].sort());
  const toggle = (id: number, on: boolean) => setSel((x) => (on ? [...x, id] : x.filter((y) => y !== id)));
  const sum = list.filter((v) => sel.includes(v.id)).reduce((n, v) => n + v.amount, 0);
  return (
    <div data-sub-pick={name} style={{ display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <b style={{ fontSize: 14 }}>{name} の伝票</b>
        <span data-sub-pick-count style={{ fontSize: 14, color: '#5b6773', fontVariantNumeric: 'tabular-nums' }}>{sel.length}／{list.length} 件　{yen(sum)} 円</span>
        <span style={{ flex: 1 }} />
        <button type="button" onClick={() => setSel(list.map((v) => v.id))} style={btn('#5b6773', false, true)}>すべて選ぶ</button>
        <button type="button" onClick={() => setSel([])} style={btn('#5b6773', false, true)}>すべて外す</button>
      </div>
      <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, maxHeight: 320, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th style={{ ...TH, width: 36 }} /><th style={{ ...TH, width: 70 }}>日付</th><th style={{ ...TH, width: 80 }}>伝票No</th><th style={TH}>借方科目</th><th style={TH}>貸方科目</th><th style={TH}>摘要</th><th style={{ ...TH, textAlign: 'right', width: 120 }}>金額</th></tr></thead>
          <tbody>
            {list.map((v) => {
              const on = sel.includes(v.id);
              return (
                <tr key={v.id} data-sub-pick-row={v.id} onClick={() => toggle(v.id, !on)} style={{ background: on ? '#f3f8f7' : '#fff', cursor: 'pointer' }}>
                  <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" aria-label={`${v.date} ${v.no} を明細にする`} checked={on} onClick={(e) => e.stopPropagation()} onChange={(e) => toggle(v.id, e.target.checked)} /></td>
                  <td style={{ ...TD, fontVariantNumeric: 'tabular-nums' }}>{v.date}</td>
                  <td style={{ ...TD, fontVariantNumeric: 'tabular-nums' }}>{v.no}</td>
                  <td style={TD}>{v.kari}</td>
                  <td style={TD}>{v.kashi}</td>
                  <td style={TD}>{v.tekiyo}</td>
                  <td style={{ ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{yen(v.amount)}</td>
                </tr>
              );
            })}
            {list.length === 0 && <tr><td colSpan={7} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>{name} の伝票はありません。</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {dirty && <span data-sub-pick-dirty style={{ fontSize: 12, fontWeight: 700, padding: '3px 8px', borderRadius: 8, background: '#fff7e6', color: '#8a5a00' }}>保存で変更内容を確定してください。</span>}
        <button type="button" data-sub-pick-cancel disabled={!dirty} onClick={() => { setSel([...saved]); toast('変更を取り消しました'); }} style={{ ...btn(), opacity: dirty ? 1 : 0.45 }}>キャンセル</button>
        <button type="button" className="submit-btn" data-sub-pick-save disabled={!dirty} onClick={() => { setPicks(name, [...sel]); toast(`${name} の明細にする伝票を保存しました（${sel.length} 件）`); }} style={{ ...btn(accent, true), opacity: dirty ? 1 : 0.45 }}>保存</button>
      </div>
    </div>
  );
}
