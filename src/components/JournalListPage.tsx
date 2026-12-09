// 日記帳（仕訳一覧）＋ 訂正・削除・検索条件・行のフラグ
//   骨格は ReportShell 共通：集計期間（月）→ 絞り込み → 表示切替 → 一覧。
//   行の操作（証憑／チェック／付箋・▲▼入換・訂正・削除）は RowActions で全一覧共通（依頼書 5.4.4）。
//   表示切替＝摘要／取引先・区分色・区分名（区分色・区分名は合算区分・親区分で起動したときに有効）。
//   検索条件・検索合計・貸借の色付けは画面上のボタン／表示（依頼書 5.4.3）。CSV 出力は「印刷 ▾」の日記帳から出力先で選ぶ（確認事項「印刷の画面遷移の統一」）。
//   旧 伝票メニューの「インポート伝票一括削除」「自動按分伝票一括削除」は右上の「一括削除 ▾」（依頼書 2.3／6.4）。
//   一括削除は年度内の全件が対象で、取込・按分の実行単位（GUID）ごとに消す（確認メモ #56）。

import { ListScroll, Pager, usePager } from './ListScroll';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { BizSwitch, useDivisionTools } from './DivisionTools';
import { FiscalMonthTabs } from './FiscalMonthTabs';
import { ExportDialog, type ExportSpec } from './ExportDialog';
import { LABEL, NUM, ReportShell, SwitchPill, TD, TH, useMoney } from './ReportShell';
import { TargetCombo } from './TargetCombo';
import { ACTION_HEAD, ACTION_TH, InternalTag, useRowActions } from './RowActions';
import { ToastView, useToast } from './Toast';
import { AdvancedSearchModal, DeleteVoucherModal, EMPTY_COND, applyCond, condActive, type SearchCond } from './VoucherEdit';
import { Chevron, Notice, SelectionBar, btn, HelpTip } from './ui';
import { Modal } from './Modal';
import { ScreenPrintMenu } from './ScreenPrintMenu';
import { displayName } from '../data';
import { useVouchers, type Voucher } from '../store/journalStore';
import { canEdit, editBlockReason, getSession, setSession, useSession } from '../store/session';
import type { MonthFilter } from '../types';
import { inPeriod, periodLabel as periodText, type Period } from '../lib/period';

interface Props {
  variant: 'form' | 'sheet';
  accent: string;
  onNavigate: (label: string) => void;
}

const KEY = '仕訳一覧';
/** 日次調査で不一致になった伝票の印の色（日次調査の「不一致」と同じ赤） */
const MARK = '#c0392b';

export function JournalListPage({ variant, accent, onNavigate }: Props) {
  // 日次調査の「伝票表示」から開いたとき：不一致が見つかった日の伝票だけを表示し、戻り導線を出す
  //   不一致の原因になっている伝票（boot.markIds）には「不一致」の印を付けて、ほかの伝票と判別できるようにする（確認メモ #127）
  const [boot] = useState(() => getSession().journalTarget);
  useEffect(() => { if (boot) setSession({ journalTarget: null }); }, [boot]);
  const markIds = boot?.markIds ?? [];
  // 印を付けた伝票が見える位置まで一覧を送る（開いた直後の1回だけ）
  useEffect(() => { if (boot?.markIds?.length) document.querySelector('[data-mismatch]')?.scrollIntoView({ block: 'nearest' }); }, [boot]);
  const all = useVouchers();
  const s = useSession();
  const money = useMoney();
  const [month, setMonthV] = useState<MonthFilter>(boot?.month ?? '8');
  const [day, setDay] = useState<number | null>(boot?.day ?? null);
  const setMonth = (v: MonthFilter) => { setMonthV(v); setDay(null); };
  /** 集計期間の範囲（月の範囲・日付の範囲。確認メモ #57／#58）。null＝月タブの単月 */
  const [range, setRange] = useState<Period | null>(null);
  const [kw, setKw] = useState('');
  /** 指定科目（確認メモ #160）：借方または貸方がこの科目の仕訳だけを表示する。空＝指定なし。科目コードの入力でも選べる */
  const [acct, setAcct] = useState('');
  const [cond, setCond] = useState<SearchCond>(EMPTY_COND);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showBiz, setShowBiz] = useState(false);
  /** 借方・貸方の色付け（依頼書 2.5／5.4.3：Fキーではなく画面上の切替） */
  const [colorDC, setColorDC] = useState(false);
  const [exp, setExp] = useState<ExportSpec | null>(null);
  const toast = useToast();
  const dt = useDivisionTools(all, accent);
  const title = displayName(KEY);

  const rows = applyCond(
    all.filter((r) => (range ? inPeriod(r.date, range) : (month == null || r.date.split('/')[0] === month) && (day == null || Number(r.date.split('/')[1]) === day)) && (!acct || r.kari === acct || r.kashi === acct) && (!kw || [r.kari, r.kashi, r.tekiyo, r.gyosha ?? ''].some((x) => x.includes(kw)))),
    cond,
  );
  const ra = useRowActions({ rows, accent, returnTo: title });
  // ページ送り（確認メモ #477）。絞り込みを変えたら 1 ページ目に戻る
  const { rows: pageRows, pager, offset } = usePager(rows, [month, day, range, acct, cond]);
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const m = month ?? '8';
  const filtered = condActive(cond) || !!kw || !!acct;
  /** 表示中の伝票に「不一致」の印を付けたものがあるとき、一覧の上に説明を出す */
  const markNotice = boot && rows.some((r) => markIds.includes(r.id)) ? (
    <span data-mismatch-note><b style={{ color: MARK }}>「不一致」</b>の印が付いた伝票が、{boot.month}月{boot.day}日の不一致{boot.markNote ? `（${boot.markNote}）` : ''}に該当する伝票です。</span>
  ) : null;
  // 複合仕訳（1伝票に複数行）が検索結果に含まれるときは、検索合計を出さず注意を表示する
  const compound = filtered && rows.some((r) => all.some((x) => x.id !== r.id && x.seq === r.seq && x.no === r.no));
  // 表示中（絞り込み後）の仕訳をそのまま出力用の表にする（CSV出力・印刷・プレビューで共用）
  const table = {
    header: ['Seq', '日付', '伝票No', '種別', '借方科目', '貸方科目', '摘要', '取引先', '金額', '区分'],
    rows: rows.map((r) => [r.seq, `令和8年${r.date.replace('/', '月')}日`, r.no, r.kind, r.kari, r.kashi, r.tekiyo, r.gyosha ?? '', r.amount, r.service]) as (string | number)[][],
  };
  /** 複数行の選択（確認メモ #28）：行頭のチェック、Shift＋クリックで範囲、Ctrl／⌘＋クリックで追加・解除 */
  const [sel, setSel] = useState<number[]>([]);
  const [lastIdx, setLastIdx] = useState<number | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  useEffect(() => { setSel([]); setLastIdx(null); }, [month, day, range, kw, acct, cond]);
  const toggleSel = (id: number, idx: number, shift: boolean) => {
    if (shift && lastIdx != null) {
      const [a, b] = [Math.min(lastIdx, idx), Math.max(lastIdx, idx)];
      const ids = rows.slice(a, b + 1).map((x) => x.id);
      setSel((cur) => Array.from(new Set([...cur, ...ids])));
    } else setSel((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setLastIdx(idx);
  };
  const selectable = ra.editable;
  const colCount = 5 + (dt.nameOn ? 1 : 0) + 1 + (selectable ? 1 : 0);

  return (
    <ReportShell
      variant={variant}
      accent={accent}
      title={title}
      returnTo={boot ? { from: boot.from, onBack: () => onNavigate(boot.from), here: `${boot.month}月${boot.day}日の伝票`, hint: '伝票を訂正したら戻り、「検査継続」で再検査します' } : null}
      tools={[
        { label: '検索条件', onClick: () => setSearchOpen(true), primary: true, icon: 'search', iconOnly: true, title: '科目・金額・摘要などで絞り込みます' },
      ]}
      extraTools={<ScreenPrintMenu page="仕訳一覧" accent={accent} data={table} />}
      period={
        <>
          <FiscalMonthTabs current={month} accent={accent} onSelect={setMonth} withAll range={range} onRange={(p) => { setRange(p); setDay(null); }} />
          <span style={{ fontSize: 14, color: '#48565f' }}>{range ? periodText(range) : month == null ? '令和8年 全期間' : day != null ? `令和8年 ${m}月${day}日（1日分）` : `令和8年 ${m}月1日 〜 令和8年 ${m}月末日`}</span>
          {day != null && <button type="button" onClick={() => setDay(null)} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid ' + accent, background: '#fff', color: accent, fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>{m}月{day}日のみ表示中 ×月全体を表示</button>}
        </>
      }
      periodAside={
        <span data-total style={{ fontSize: 14, color: '#48565f' }}>
          <b style={{ color: '#22303c' }}>{rows.length}</b> 件
          {compound ? (
            <span title="1枚の伝票に複数行ある仕訳（複合仕訳）が含まれるため、金額を単純に合計できません" style={{ padding: '2px 8px', borderRadius: 8, background: '#fff7e6', border: '1px solid #f3d9b0', color: '#8a5a00', fontSize: 12, fontWeight: 700 }}>複合仕訳を含むため検索合計は表示できません</span>
          ) : (
            // 金額の合計は出さない（確認メモ #260）。動作環境で「検索合計」を有効にしているときだけ、絞り込み中に検索合計を出す
            filtered && s.env.searchTotal ? <>検索合計 <b style={{ color: accent, fontVariantNumeric: 'tabular-nums' }}>{money(total)}</b></> : null
          )}
        </span>
      }
      targetLabel="絞り込み"
      listNote={<HelpTip text={['行をクリックすると伝票を訂正できます', '行にマウスを載せると、表示順の入換（↑↓・左端のつまみをドラッグ）と削除のボタンが出ます', ...(selectable ? ['行頭のチェックで複数行を選び、まとめて削除できます'] : [])]} />}
      target={
        <>
          <span style={LABEL}>指定科目</span>
          <TargetCombo id="journal-account" value={acct} onChange={setAcct} accent={accent} width={300} hint={false} clearable />
          <input className="search-input" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="科目・摘要・取引先で絞り込み" autoComplete="off" style={{ width: 240, padding: '7px 10px', border: '1px solid #cfd8e0', borderRadius: 8, fontSize: 14, fontFamily: 'inherit', outline: 'none' }} />
          {condActive(cond) && <button type="button" onClick={() => setCond(EMPTY_COND)} style={{ padding: '4px 10px', borderRadius: 8, border: '1px solid ' + accent, background: '#fff', color: accent, fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>検索条件で絞り込み中 ×解除</button>}
          <span style={{ fontSize: 12, color: '#9aa5b1' }}>金額・伝票No・付箋・区分などは右上の「検索条件」で指定します</span>
        </>
      }
      switches={
        <>
          <BizSwitch on={showBiz} onChange={setShowBiz} accent={accent} />
          <SwitchPill label="貸借の色付け" on={colorDC} onChange={setColorDC} accent={accent} title="借方科目を青、貸方科目を赤で表示します" />
          {dt.switches}
        </>
      }
      controls={dt.legend}
      notice={markNotice || ra.notice ? <>{markNotice}{ra.notice}</> : undefined}
    >
      <ToastView msg={toast.msg} />
      <SelectionBar count={sel.length} unit="行" hint={<HelpTip text={['Shift＋クリックで範囲を選びます', 'Ctrl／⌘＋クリックで追加・解除します']} />} onClear={() => setSel([])} actions={<button type="button" data-action="選択した行を削除" onClick={() => setDelOpen(true)} style={btn('#c0392b', true, true)}>選択した行を削除</button>} />
      <Pager pager={pager} accent={accent} position="top" unit="行" />
      <ListScroll>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
            <tr>
              {selectable && <th style={{ ...TH, width: 34, textAlign: 'center' }}><input type="checkbox" aria-label="表示中の行をすべて選択" title="表示中の行をすべて選択" checked={pageRows.length > 0 && pageRows.every((r) => sel.includes(r.id))} onChange={() => { const ids = pageRows.map((r) => r.id); setSel((cur) => (ids.every((id) => cur.includes(id)) ? cur.filter((id) => !ids.includes(id)) : Array.from(new Set([...cur, ...ids])))); }} /></th>}
              <th style={{ ...TH, width: 60 }}>Seq-No</th>
              <th style={{ ...TH, width: 100 }}>日</th>
              <th style={{ ...TH, width: 60 }}>伝票</th>
              {dt.nameOn && <th style={{ ...TH, width: 130 }}>区分名</th>}
              <th style={TH}>借方 ― 貸方 ／ {showBiz ? '取引先' : '摘要'}</th>
              <th style={{ ...TH, width: 130, textAlign: 'right' }}>金額</th>
              <th style={ACTION_TH}>{ACTION_HEAD}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={colCount} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 40 }}>該当する仕訳がありません。</td></tr>
            )}
            {pageRows.map((r, idx) => {
              // 日次調査で不一致の原因になっている伝票（確認メモ #127）：行の色・左端の赤い帯・「不一致」ラベルで示す
              const marked = markIds.includes(r.id);
              const bar = marked ? { boxShadow: `inset 4px 0 0 ${MARK}` } : null;
              return (
              <tr key={r.id} data-voucher={r.id} data-mismatch={marked || undefined} data-selected={sel.includes(r.id) || undefined} data-dark-row={sel.includes(r.id) || marked ? undefined : dt.rowDark(r)} {...ra.rowProps(r)} onClick={(e) => { if (selectable && (e.shiftKey || e.metaKey || e.ctrlKey)) { e.preventDefault(); toggleSel(r.id, offset + idx, e.shiftKey); return; } ra.rowProps(r).onClick(e); }} style={{ background: sel.includes(r.id) ? '#fff7cc' : marked ? '#fdecea' : dt.rowBg(r) }}>
                {selectable && <td style={{ ...TD, textAlign: 'center', ...bar }} onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={sel.includes(r.id)} onChange={() => undefined} onClick={(e) => toggleSel(r.id, offset + idx, e.shiftKey)} aria-label={`Seq ${r.seq} を選択`} /></td>}
                <td style={selectable ? TD : { ...TD, ...bar }}><div style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{ra.handle(r)}{dt.chip(r)}{r.seq}{marked && <span data-mismatch-tag title={`日次調査で不一致になった伝票${boot?.markNote ? `（${boot.markNote}）` : ''}`} style={{ marginLeft: 6, padding: '0 6px', borderRadius: 6, background: MARK, color: '#fff', fontSize: 12 }}>不一致</span>}</div></td>
                <td style={TD}><div style={{ fontSize: 12, color: '#9aa5b1' }}>{r.kind}{r.source && <span data-source={r.source} title={r.source === '自動按分' ? `自動按分で登録した伝票（${r.from ?? ''}）` : `別システムから取り込んだ伝票（${r.from ?? ''}）`} data-keep-color style={{ marginLeft: 3, padding: '0 4px', borderRadius: 4, background: '#eef2f5', color: '#5b6773', fontWeight: 700 }}>{r.source === '自動按分' ? '按分' : r.source}</span>}</div><div style={{ whiteSpace: 'nowrap' }}>{r.date}<InternalTag v={r} /></div></td>
                <td style={TD}>{r.no}</td>
                {dt.nameOn && <td style={TD}>{dt.nameTag(r)}</td>}
                <td style={TD}>
                  <div style={{ display: 'flex', gap: 12 }}>
                    <span style={{ fontWeight: 500, minWidth: 180, color: colorDC ? '#2c5f9e' : undefined }}>{r.kari}</span>
                    <span style={{ color: '#9aa5b1' }}>―</span>
                    <span style={{ color: colorDC ? '#b0426a' : '#48565f' }}>{r.kashi}</span>
                  </div>
                  <div style={{ fontSize: 12, color: '#7a8794', marginTop: 2 }}>{showBiz ? (r.gyosha || '取引先なし') : r.tekiyo}{!showBiz && r.gyosha ? `　／ ${r.gyosha}` : ''}{r.cheque ? `　小切手 ${r.cheque}` : ''}</div>
                </td>
                <td style={{ ...NUM, fontWeight: 700 }}>{money(r.amount)}</td>
                <td style={{ ...TD, paddingTop: 5, paddingBottom: 5 }}>{ra.cell(r)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </ListScroll>
      <Pager pager={pager} accent={accent} position="bottom" unit="行" />
      {ra.modals}
      {delOpen && <DeleteVoucherModal rows={all.filter((r) => sel.includes(r.id))} multi onClose={() => setDelOpen(false)} onDeleted={() => { toast.show(`${sel.length} 行の仕訳を削除しました`); setSel([]); }} />}
      <AdvancedSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} cond={cond} onApply={setCond} accent={accent} />
      <ExportDialog spec={exp} onClose={() => setExp(null)} accent={accent} />
      {dt.modal}
    </ReportShell>
  );
}

/** 旧 伝票メニューの「インポート伝票一括削除」「自動按分伝票一括削除」（依頼書 2.3／6.4）。取込・按分の単位を選ぶ画面を開く。入力内容を持たないメニューなので Esc で閉じてよい */
function BulkDeleteMenu({ open, onToggle, onPick, small, up, disabled, reason }: { open: boolean; onToggle: () => void; onPick: (src: NonNullable<Voucher['source']>) => void; /** 小さめのボタン（ホームのカードの左下） */ small?: boolean; /** メニューを上に開く */ up?: boolean; disabled?: boolean; reason?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onToggle(); };
    const out = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onToggle(); };
    window.addEventListener('keydown', h);
    window.addEventListener('mousedown', out);
    return () => { window.removeEventListener('keydown', h); window.removeEventListener('mousedown', out); };
  }, [open, onToggle]);
  const item: CSSProperties = { display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: 8, fontSize: 14, fontWeight: 700, color: '#c0392b', fontFamily: 'inherit', cursor: 'pointer' };
  return (
    <span ref={ref} style={{ position: 'relative', display: 'inline-flex' }} data-bulk-delete>
      <button type="button" onClick={disabled ? undefined : onToggle} aria-expanded={open} aria-haspopup="menu" aria-disabled={disabled || undefined} title={disabled ? reason : 'インポート伝票・自動按分伝票をまとめて削除します'} style={small ? { display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 8px', border: '1px solid ' + (disabled ? '#e3e8ec' : '#f2c9c2'), borderRadius: 6, background: '#fff', color: disabled ? '#b3bcc5' : '#c0392b', fontSize: 12, fontWeight: 700, fontFamily: 'inherit', cursor: disabled ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' } : { ...btn('#c0392b', false, true), display: 'inline-flex', alignItems: 'center', gap: 4 }}>一括削除<Chevron open={open} color="currentColor" /></button>
      {open && (
        <div role="menu" style={{ position: 'absolute', ...(up ? { left: 0, bottom: 'calc(100% + 4px)' } : { right: 0, top: 'calc(100% + 4px)' }), zIndex: 40, minWidth: 280, background: '#fff', border: '1px solid #e2e8ee', borderRadius: 10, boxShadow: '0 10px 30px rgba(20,30,40,.14)', padding: 6 }}>
          <div style={{ padding: '4px 10px 6px', fontSize: 12, color: '#8290a0', lineHeight: 1.6 }}>年度内の全件が対象です。削除した仕訳は元に戻せません。</div>
          {(['インポート', '自動按分'] as const).map((src) => (
            <button key={src} type="button" role="menuitem" data-bulk-src={src} onClick={() => onPick(src)} style={item}>
              {src}伝票を一括削除
              <span style={{ display: 'block', fontSize: 12, color: '#8290a0', fontWeight: 500 }}>{src === 'インポート' ? '小口現金・預金出納・減価償却・AI自動仕訳・給与などから取り込んだ伝票（行に「インポート」の印）' : '自動按分で登録した伝票（行に「按分」の印）'}</span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/** ホームの「日記帳・元帳」カードの左下に置く一括削除（確認メモ #261：日記帳の画面から移した）。
 *  メニュー → 取込・按分の単位を選ぶ → 削除の確認。確認で「削除しないで戻る」を押すと、選んだ単位を残したまま選択画面へ戻る（確認メモ #262） */
export function BulkDeleteLauncher() {
  const s = useSession();
  const all = useVouchers();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<NonNullable<Voucher['source']> | null>(null);
  const [back, setBack] = useState<{ src: NonNullable<Voucher['source']>; ids: number[] } | null>(null);
  const [ids, setIds] = useState<number[] | null>(null);
  const ok = canEdit(s);
  return (
    <>
      <BulkDeleteMenu small up open={open} disabled={!ok} reason={editBlockReason(s)} onToggle={() => setOpen((o) => !o)} onPick={(x) => { setOpen(false); setBack(null); setSrc(x); }} />
      {src && <BulkDeleteModal src={src} all={all} initial={back?.src === src ? back.ids : undefined} onClose={() => { setSrc(null); setBack(null); }} onConfirm={(list) => { setBack({ src, ids: list }); setSrc(null); setIds(list); }} />}
      {ids && <DeleteVoucherModal rows={all.filter((r) => ids.includes(r.id))} multi onClose={() => { setIds(null); setBack(null); }} onCancel={back ? () => { setIds(null); setSrc(back.src); } : undefined} onDeleted={() => toast.show(`${ids.length} 行の仕訳を削除しました`)} />}
      <ToastView msg={toast.msg} />
    </>
  );
}

/** 一括削除の対象を選ぶ：年度内のインポート伝票／自動按分伝票を、取込・按分の実行単位（既存の GUID）ごとに一覧し、選んだ単位の全件を削除確認へ渡す（確認メモ #56） */
export function BulkDeleteModal({ src, all, onClose, onConfirm, initial }: { src: NonNullable<Voucher['source']>; all: Voucher[]; onClose: () => void; onConfirm: (ids: number[]) => void; /** 削除の確認から戻ったとき、選んでいた伝票（確認メモ #262） */ initial?: number[] }) {
  const money = useMoney();
  const groups = useMemo(() => {
    const map = new Map<string, Voucher[]>();
    all.filter((r) => r.source === src).forEach((r) => { const k = r.batch ?? 'none'; map.set(k, [...(map.get(k) ?? []), r]); });
    return Array.from(map.entries()).map(([batch, rows]) => ({ batch, rows, from: rows[0].from ?? src, first: rows[0].date, last: rows[rows.length - 1].date, total: rows.reduce((a, r) => a + r.amount, 0) }));
  }, [all, src]);
  const [picked, setPicked] = useState<string[]>(() => (initial ? groups.filter((g) => g.rows.some((r) => initial.includes(r.id))).map((g) => g.batch) : []));
  const ids = groups.filter((g) => picked.includes(g.batch)).flatMap((g) => g.rows.map((r) => r.id));
  const th: CSSProperties = { ...TH, whiteSpace: 'nowrap' };
  return (
    <Modal open onClose={onClose} width={760} title={`${src}伝票の一括削除`}>
      <div data-bulk-delete-modal style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        <Notice tone="warn">{src === 'インポート' ? '別システム（小口現金・預金出納・減価償却・AI自動仕訳・給与など）から取り込んだ伝票を、取込の単位ごとに年度内の全件まとめて削除します。' : '自動按分で登録した伝票を、実行の単位ごとに年度内の全件まとめて削除します。'}<b style={{ color: '#c0392b' }}>削除した仕訳は元に戻せません。</b></Notice>
        {groups.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#9aa5b1', fontSize: 14 }}>この年度に{src}伝票はありません。</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ ...th, width: 34 }}><input type="checkbox" aria-label="すべて選択" checked={picked.length === groups.length} onChange={() => setPicked(picked.length === groups.length ? [] : groups.map((g) => g.batch))} /></th><th style={th}>{src === 'インポート' ? '取込元' : '按分テンプレート'}</th><th style={th}>{src === 'インポート' ? '取込' : '実行'}の単位</th><th style={th}>期間</th><th style={{ ...th, textAlign: 'right' }}>件数</th><th style={{ ...th, textAlign: 'right' }}>合計金額</th></tr></thead>
            <tbody>
              {groups.map((g) => { const on = picked.includes(g.batch); return (
                <tr key={g.batch} data-batch={g.batch} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== g.batch) : [...p, g.batch]))} style={{ cursor: 'pointer', background: on ? '#fff7cc' : undefined }}>
                  <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" checked={on} onChange={() => undefined} aria-label={`${g.from} ${g.first} を選択`} /></td>
                  <td style={TD}><b>{g.from}</b></td>
                  <td style={{ ...TD, fontSize: 12, color: '#7a8794', fontFamily: 'ui-monospace, monospace' }}>{g.batch}</td>
                  <td style={TD}>令和8年 {g.first} 〜 {g.last}</td>
                  <td style={NUM}>{g.rows.length} 件</td>
                  <td style={NUM}>{money(g.total)}</td>
                </tr>
              ); })}
            </tbody>
          </table>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 14, color: '#48565f' }}>{picked.length} 単位・{ids.length} 件を選択中</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose} style={btn()}>キャンセル</button>
            <button type="button" className="submit-btn" disabled={ids.length === 0} onClick={() => onConfirm(ids)} style={{ ...btn('#c0392b', true), opacity: ids.length === 0 ? 0.5 : 1 }} data-bulk-confirm>選択した {ids.length} 件の削除確認へ</button>
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#9aa5b1' }}>次の画面で対象の仕訳を確認してから削除します。</div>
      </div>
    </Modal>
  );
}
