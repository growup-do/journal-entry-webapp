// 伝票入力の強化部品（提案D／E／L）
//   入力設定ダイアログ、取引区分（7種）の表示、確認ダイアログ（誤伝票／費用間／収益間）、予算状況グラフ、
//   定型仕訳・連続定型仕訳の呼出し、自動按分仕訳の実行、特殊金額入力、決算附属明細書への登録ダイアログ。
//   useEntryTools … 4形式共通の機能ボタン（伝票の操作／行の操作／入力補助／参照）とショートカット、付随するダイアログ一式
//   （依頼書 5.3.3／5.3.4／5.3.6／付録A：ファンクションキーの代替）。

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Modal } from './Modal';
import { NUM, TD, TH } from './ReportShell';
import { Field, HelpTip, Notice, Toggle, btn, input, numInput, toInt, yen } from './ui';
import { ENTRY_DATE_RANGE, EntryMonthNote, focusId } from './EntryCommon';
import { ActButton, ActionGroup, ConfirmModal, ENTRY_FORMATS, FORMAT_KIND, FUND_MODES, FUND_MODE_NOTE, INTERNAL_SIDES, ReadOnlyBanner, ShortcutHelpModal, entryDateOfKey, entryMonthKey, nextFusen, openCandidatesOfFocused, parseEntryDate, parseEntryMonth, useShortcuts, type EntryFormat, type FundMode, type FusenColor, type InternalSide, type Shortcut } from './EntryCommon';
import { AccountBalanceModal, CalendarModal, CashBalanceModal } from './SingleEntryTools';
import { AllocationWizardModal, blankAllocation, type AllocationWiz } from './TemplateWizards';
import type { TableData } from './PrintCenter';
import { PrintOutDialog } from './PrintOutDialog';
import { SerialTemplateModal } from './SerialTemplateModal';
import { DeleteVoucherModal, EditVoucherModal, VoucherPickerModal } from './VoucherEdit';
import { BulkDeleteModal } from './JournalListPage';
import { ScreenPrintMenu } from './ScreenPrintMenu';
import { displayName } from '../data';
import { TORIHIKI_COLOR, budgetSample, judgeTorihiki, type Torihiki7 } from '../lib/accounts';
import { addVoucher, getVouchers, useVouchers, type Voucher } from '../store/journalStore';
import { DONATION_KINDS, DONOR_ATTRS, addDonations, type DonationRow } from '../store/donationStore';
import { KOKKO_KINDS, addKokko, kokkoSide, type KokkoRow } from '../store/kokkoStore';
export { DONATION_KINDS, DONOR_ATTRS };
import { canEnterVoucher, entryBlockReason, entryDivisionsOf, type EntryDivisionCtl } from '../lib/entryDivision';
import { allocate, allocationPages, isTransferForm, shareText, type AllocatedVoucher, type JournalTemplate } from '../store/session';
import { isViewOnly, setSession, specialRatesOf, splitSpecialAmount, useSession, type AllocationTemplate, type InputSettings, type TemplateLine } from '../store/session';

export { WATCHED, watchedStatement } from './EntryCommon';
import { watchedStatement } from './EntryCommon';
import { getHojoConf, type Grant } from '../store/hojoConfStore';
import { addHojo } from '../store/hojoStore';

/* ---------------- 入力設定（既存「入力の変更」＋詳細設定） ---------------- */
export function InputSettingsModal({ open, onClose, accent }: { open: boolean; onClose: () => void; accent: string }) {
  const s = useSession();
  const [v, setV] = useState<InputSettings>(s.input);
  const set = (p: Partial<InputSettings>) => setV((x) => ({ ...x, ...p }));
  return (
    <Modal open={open} onClose={onClose} width={560} title="入力の変更（詳細設定）">
      <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="伝票No"><div style={{ display: 'flex', gap: 10, fontSize: 14 }}>{(['自動', '手入力'] as const).map((o) => <label key={o} style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="radio" checked={v.voucherNo === o} onChange={() => set({ voucherNo: o })} />{o === '自動' ? '自動伝票番号（月日ー連番）' : '伝票Noを手入力する'}</label>)}</div></Field>
          <Field label="表示フォント"><div style={{ display: 'flex', gap: 10, fontSize: 14 }}>{(['大き目', '小さ目'] as const).map((o) => <label key={o} style={{ display: 'flex', gap: 5, alignItems: 'center' }}><input type="radio" checked={v.font === o} onChange={() => set({ font: o })} />{o}</label>)}</div></Field>
        </div>
        <div style={{ display: 'grid', gap: 8 }}>
          <Toggle on={v.shohyo} onChange={(x) => set({ shohyo: x })} accent={accent} label="証憑の入力をする（有／無）" />
          <Toggle on={v.cheque} onChange={(x) => set({ cheque: x })} accent={accent} label="小切手Noの入力をする" />
          <Toggle on={v.tekiyoCode} onChange={(x) => set({ tekiyoCode: x })} accent={accent} label="摘要コードの入力をする（摘要辞書から検索）" />
          <Toggle on={v.gyoshaCode} onChange={(x) => set({ gyoshaCode: x })} accent={accent} label="取引先コードの入力をする（取引先から検索）" />
          <Toggle on={v.spare1} onChange={(x) => set({ spare1: x })} accent={accent} label="入力予備１を入力する（用途は自由）" />
          <Toggle on={v.spare2} onChange={(x) => set({ spare2: x })} accent={accent} label="入力予備２を入力する" />
          <Toggle on={v.keepLast} onChange={(x) => set({ keepLast: x })} accent={accent} label="登録後も直前の借方・貸方科目を残す（日付は常に残ります）" />
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={onClose} style={btn()}>中止</button><button type="button" className="submit-btn" onClick={() => { setSession({ input: v }); onClose(); }} style={btn(accent, true)}>決定</button></div>
      </div>
    </Modal>
  );
}

/* ---------------- 取引区分バッジ ---------------- */
export function TorihikiBadge({ kari, kashi, force, blocked, right }: { kari: string; kashi: string; force: boolean; /** 登録できない仕訳（赤で表示） */ blocked?: boolean; /** バッジの右側に置くもの（資金モードの切替） */ right?: ReactNode }) {
  const j = judgeTorihiki(kari, kashi, force);
  const c = blocked ? { bg: '#fdeee9', fg: '#c0392b', note: '登録できない仕訳です。科目の下の表示を確認してください' } : j.kind === '要確認' ? { bg: '#fff6dd', fg: '#7a5600', note: '確認のうえ登録できます' } : TORIHIKI_COLOR[j.kind];
  const text = blocked ? '登録できません' : j.kind === '要確認' ? `確認が必要${j.reason ? `（${j.reason}）` : ''}` : j.kind;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <span title={c.note} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 12px', borderRadius: 8, background: c.bg, color: c.fg, fontSize: 14, fontWeight: 800, border: '1px solid ' + c.fg + '33', whiteSpace: 'nowrap' }}>
        <span style={{ width: 8, height: 8, borderRadius: '50%', background: c.fg }} />{text}
      </span>
      {right}
    </div>
  );
}

/* ---------------- 内部取引スイッチ（相手区分の入力欄の中に置く） ---------------- */
export function InternalSwitch({ on, onToggle, disabled, locked, title, id, onNext }: { on: boolean; onToggle: () => void; disabled?: boolean; /** 内部取引科目を使っているため自動でオン（切り替え不可） */ locked?: boolean; title?: string; /** Enter 送りの順序に入れるための id */ id?: string; /** Enter で次の入力欄へ（Shift+Enter はオン／オフの切替） */ onNext?: () => void }) {
  const off = disabled || locked;
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (e.shiftKey) {
      // キーボードでの切替はカーソルをスイッチに残す（続けて Shift+Enter で戻せる。Enter で次の欄へ）
      const el = e.currentTarget;
      if (!off) { onToggle(); window.setTimeout(() => el.focus(), 10); }
      return;
    }
    onNext?.();
  };
  return (
    <button id={id} type="button" role="switch" aria-checked={on} data-menu="内部取引" className="ef-act" disabled={disabled} aria-disabled={off || undefined} onKeyDown={onKey} onClick={() => { if (!off) onToggle(); }} data-tip={off ? (title ?? (locked ? '内部取引科目（区分間繰入金など）を使っているため自動でオンです。科目を変えるとオフにできます' : undefined)) : undefined} title={off ? undefined : (title ?? (on ? '内部取引をオフにします（相手区分の入力欄を閉じます）。Shift+Enter でも切替' : '内部取引としてあつかい、相手区分を入力できるようにします。Shift+Enter でも切替'))} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 7, padding: '3px 4px', border: 'none', background: 'transparent', fontFamily: 'inherit', cursor: off ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1 }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: on ? '#6b3fb5' : '#5b6773', whiteSpace: 'nowrap' }}>内部取引</span>
      <span aria-hidden style={{ position: 'relative', width: 38, height: 22, borderRadius: 11, background: on ? '#6b3fb5' : '#c3ccd4', transition: 'background .15s', flex: 'none' }}>
        <span style={{ position: 'absolute', top: 2, left: 2, width: 18, height: 18, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)', transform: on ? 'translateX(16px)' : 'translateX(0)', transition: 'transform .15s' }} />
      </span>
      <span style={{ fontSize: 12, fontWeight: 700, color: on ? '#6b3fb5' : '#8895a3', minWidth: 22, textAlign: 'left' }}>{on ? 'オン' : 'オフ'}</span>
    </button>
  );
}

/* ---------------- 内部取引の側（なし／借方／貸方。確認メモ #186） ---------------- */
const SIDE_COLOR = '#6b3fb5';
/** 貸借のどちらを内部取引にするかを選ぶ。両方を内部取引にすることはできない。←→ か Shift+Enter で切替、Enter で次の欄へ */
export function InternalSideSwitch({ side, onChange, disabled, locked, title, id, onNext, noNone }: { side: InternalSide; onChange: (s: InternalSide) => void; disabled?: boolean; /** 内部取引科目を使っているため、その側に固定（切り替え不可） */ locked?: boolean; title?: string; id?: string; onNext?: () => void; /** 「なし」を出さない（入力補助の［内部取引］で欄を出したとき。確認メモ #330） */ noNone?: boolean }) {
  const off = disabled || locked;
  const opts = noNone ? INTERNAL_SIDES.filter(Boolean) : INTERNAL_SIDES;
  const step = (d: 1 | -1) => { if (off) return; const i = opts.indexOf(side); onChange(opts[i < 0 ? 0 : (i + d + opts.length) % opts.length]); };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing || e.altKey) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); step(1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); return; }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (e.shiftKey) { step(1); return; }
    onNext?.();
  };
  const tip = title ?? (locked ? '内部取引科目（区分間繰入金など）を使っている側に固定しています。科目を変えると選び直せます' : '貸借のどちらを内部取引にするかを選びます（両方を内部取引にすることはできません）。←→ か Shift+Enter で切替、Enter で次の欄へ');
  return (
    <div id={id} role="radiogroup" aria-label="内部取引" tabIndex={disabled ? -1 : 0} data-menu="内部取引" data-internal-side={side || 'なし'} className="ef-act" onKeyDown={onKey} title={tip} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 7, padding: '3px 4px', borderRadius: 8, opacity: disabled ? 0.55 : 1 }}>
      <span style={{ fontSize: 14, fontWeight: 700, color: side ? SIDE_COLOR : '#5b6773', whiteSpace: 'nowrap' }}>内部取引</span>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, border: '1px solid #cfd8e0', borderRadius: 8, background: '#eef2f5' }}>
        {opts.map((s) => {
          const on = s === side;
          return <button key={s || 'none'} type="button" role="radio" aria-checked={on} tabIndex={-1} data-side={s || 'なし'} disabled={disabled} aria-disabled={off || undefined} onClick={() => { if (!off) onChange(s); }} style={{ padding: '3px 10px', borderRadius: 6, border: 'none', background: on ? (s ? SIDE_COLOR : '#7a8794') : 'transparent', color: on ? '#fff' : off ? '#a9b3bd' : '#48565f', fontSize: 14, fontWeight: on ? 800 : 600, fontFamily: 'inherit', cursor: off ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}>{s || 'なし'}</button>;
        })}
      </span>
    </div>
  );
}

/* ---------------- 確認ダイアログ（誤伝票／費用間／収益間） ---------------- */
export function EntryConfirmModal({ open, kind, reason, onClose, onProceed, accent, issues }: { open: boolean; kind: Torihiki7; reason?: string; onClose: () => void; onProceed: (dontShow: boolean) => void; accent: string; /** 確認して続行できる警告の一覧（指定時はこの内容を表示） */ issues?: { code: string; title: string; detail: string }[] }) {
  const [dont, setDont] = useState(false);
  if (issues && issues.length > 0) {
    const canHide = issues.some((i) => i.code === 'expense' || i.code === 'income');
    return (
      <Modal open={open} onClose={onClose} width={560} title="確認画面" strict>
        <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <span aria-hidden style={{ width: 40, height: 40, borderRadius: '50%', background: '#fff1c9', color: '#8a6200', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 900, flex: 'none' }}>!</span>
            <div style={{ fontSize: 14, lineHeight: 1.8 }}>登録の前に、次の内容を確認してください。<br /><span style={{ color: '#7a8794', fontSize: 14 }}>登録できない仕訳（エラー）ではありません。内容に問題がなければ、このまま登録できます。</span></div>
          </div>
          <div style={{ border: '1px solid #ecd08a', borderLeft: '5px solid #7a5600', background: '#fff6dd', borderRadius: 9, padding: '9px 12px', color: '#7a5600', fontSize: 14, lineHeight: 1.7 }}>
            <ul style={{ margin: 0, paddingLeft: 20 }}>{issues.map((i) => <li key={i.code}><b>{i.title}</b>　<span style={{ fontWeight: 400 }}>{i.detail}</span></li>)}</ul>
          </div>
          {canHide && <label style={{ fontSize: 14, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dont} onChange={(e) => setDont(e.target.checked)} />費用科目間・収益科目間の振替の確認を、今後は表示しない（動作環境で戻せます）</label>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="ef-act" onClick={onClose} style={btn()}>入力に戻る</button>
            <button type="button" className="ef-act" autoFocus onClick={() => onProceed(dont)} style={{ ...btn('#d99a00', true), borderColor: '#b07d00' }}>確認して登録</button>
          </div>
        </div>
      </Modal>
    );
  }
  void accent;
  const blocked = kind === '要確認' && reason === '誤伝票';
  const msg = reason === '費用間' ? '費用の科目から費用の科目に金額を振り替えようとしています。' : reason === '収益間' ? '収入の科目から収入の科目に金額を振り替えようとしています。' : '誤った伝票、または通常は入力することのない伝票です。';
  return (
    <Modal open={open} onClose={onClose} width={520} title="確認画面" strict>
      <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ width: 40, height: 40, borderRadius: '50%', background: '#fdeee9', color: '#c0392b', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 900, flex: 'none' }}>!</span>
          <div style={{ fontSize: 14, lineHeight: 1.8 }}>{msg}<br />{blocked ? <b style={{ color: '#c0392b' }}>この伝票は登録できません。借方・貸方の科目を確認してください。</b> : '内容を確認のうえ、このまま登録する場合は「確認して登録」を押してください。'}</div>
        </div>
        {!blocked && <label style={{ fontSize: 14, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={dont} onChange={(e) => setDont(e.target.checked)} />今後、この画面を表示しない（環境設定で戻せます）</label>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" onClick={onClose} style={btn()}>{blocked ? 'OK' : '戻る'}</button>
          {!blocked && <button type="button" className="submit-btn" onClick={() => onProceed(dont)} style={btn(accent, true)}>確認して登録</button>}
        </div>
      </div>
    </Modal>
  );
}

/* ---------------- 予算残・達成率（クリックで予算状況グラフ） ---------------- */
export function BudgetHintLive({ account, threshold, onOpen }: { account: string; threshold: number; onOpen: () => void }) {
  const b = budgetSample(account);
  if (!b) return <div style={{ display: 'flex', gap: 16, marginTop: 4, fontSize: 12, color: '#8290a0', padding: '3px 0' }}><span>予算残 <b style={{ color: '#7a8794', fontWeight: 600 }}>—</b></span><span>達成率 <b style={{ color: '#7a8794', fontWeight: 600 }}>—</b></span></div>;
  const over = b.rate * 100 >= threshold;
  return (
    <button type="button" onClick={onOpen} title="クリックで予算状況グラフ" style={{ display: 'flex', gap: 16, marginTop: 4, fontSize: 12, color: '#7a8794', background: over ? '#fdeee9' : '#f8fafc', border: '1px dashed ' + (over ? '#f2c9c2' : '#dde4ea'), borderRadius: 8, padding: '3px 9px', cursor: 'pointer', fontFamily: 'inherit', width: '100%', textAlign: 'left' }}>
      <span>予算残 <b style={{ color: over ? '#c0392b' : '#22303c', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{yen(b.remain)}</b></span>
      <span>達成率 <b style={{ color: over ? '#c0392b' : '#22303c', fontWeight: 700 }}>{(b.rate * 100).toFixed(1)}%</b></span>
      {over && <span style={{ marginLeft: 'auto', color: '#c0392b', fontWeight: 700 }}>予算チェック：{threshold}%超</span>}
      <span style={{ marginLeft: over ? 0 : 'auto', color: '#9aa5b1' }}>グラフ ▸</span>
    </button>
  );
}

export function BudgetGraphModal({ open, onClose, account }: { open: boolean; onClose: () => void; account: string }) {
  const b = budgetSample(account);
  // 3月の次に決算月を置く（確認メモ #185）。予算の累計は 3月で年間予算に達し、決算月は同額
  const months = ['4', '5', '6', '7', '8', '9', '10', '11', '12', '1', '2', '3', '決'];
  const series = useMemo(() => {
    if (!b) return null;
    const budgetLine = months.map((_, i) => Math.round((b.budget * Math.min(i + 1, 12)) / 12));
    const initialLine = months.map((_, i) => Math.round((b.budget * 0.95 * Math.min(i + 1, 12)) / 12));
    const actual = months.map((_, i) => (i <= 4 ? Math.round((b.actual * (i + 1)) / 5) : null));
    const remain = months.map((_, i) => (i <= 4 ? b.budget - Math.round((b.actual * (i + 1)) / 5) : null));
    return { budgetLine, initialLine, actual, remain };
  }, [b, account]);
  if (!b || !series) return null;
  const W = 640, H = 260, L = 60, R = 16, T = 16, B = 36;
  const max = Math.max(b.budget, ...series.actual.filter((x): x is number => x != null)) * 1.05;
  const x = (i: number) => L + (i * (W - L - R)) / (months.length - 1);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const path = (arr: (number | null)[]) => arr.map((v, i) => (v == null ? '' : `${i === 0 || arr[i - 1] == null ? 'M' : 'L'}${x(i)},${y(v)}`)).join(' ');
  return (
    <Modal open={open} onClose={onClose} width={720} title={<>予算状況グラフ <span style={{ fontSize: 14, color: '#7a8794', fontWeight: 500, marginLeft: 8 }}>{account}</span></>}>
      <div style={{ padding: '10px 22px 18px' }}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', fontFamily: 'inherit' }}>
          {[0, 0.25, 0.5, 0.75, 1].map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} stroke="#eef2f5" /><text x={L - 6} y={y(max * t) + 4} fontSize="10" textAnchor="end" fill="#8290a0">{yen(Math.round(max * t / 1000))}千</text></g>)}
          {months.map((m, i) => <text key={m} x={x(i)} y={H - 14} fontSize="10.5" textAnchor="middle" fill={m === '決' ? '#6b3fb5' : '#5b6773'} fontWeight={m === '決' ? 700 : 400}>{m === '決' ? '決算月' : `${m}月`}</text>)}
          <path d={path(series.initialLine)} fill="none" stroke="#9aa5b1" strokeWidth="1.5" strokeDasharray="4 3" />
          <path d={path(series.budgetLine)} fill="none" stroke="#2c5f9e" strokeWidth="2" />
          <path d={path(series.actual)} fill="none" stroke="#c0392b" strokeWidth="2.5" />
          <path d={path(series.remain)} fill="none" stroke="#1f7a52" strokeWidth="2" />
          {series.actual.map((v, i) => v != null && <circle key={i} cx={x(i)} cy={y(v)} r="3.5" fill="#c0392b" />)}
        </svg>
        <div style={{ display: 'flex', gap: 16, fontSize: 14, color: '#5b6773', flexWrap: 'wrap', marginTop: 6 }}>
          <span><span style={{ display: 'inline-block', width: 18, height: 3, background: '#2c5f9e', verticalAlign: 'middle', marginRight: 5 }} />年間予算（累計）</span>
          <span><span style={{ display: 'inline-block', width: 18, height: 0, borderTop: '2px dashed #9aa5b1', verticalAlign: 'middle', marginRight: 5 }} />当初予算</span>
          <span><span style={{ display: 'inline-block', width: 18, height: 3, background: '#c0392b', verticalAlign: 'middle', marginRight: 5 }} />実績（累計・8月まで）</span>
          <span><span style={{ display: 'inline-block', width: 18, height: 3, background: '#1f7a52', verticalAlign: 'middle', marginRight: 5 }} />予算残高</span>
          <span style={{ marginLeft: 'auto' }}>予算 {yen(b.budget)}／実績 {yen(b.actual)}／残 {yen(b.remain)}（達成率 {(b.rate * 100).toFixed(1)}%）</span>
        </div>
        <div style={{ fontSize: 12, color: '#9aa5b1', marginTop: 6 }}>登録中・訂正中の伝票の金額はグラフに反映しません（登録後に再表示）。年間予算と当初予算が同額の場合は年間予算の線のみ表示します。</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}><button type="button" onClick={onClose} style={btn()}>閉じる</button></div>
      </div>
    </Modal>
  );
}

/* ---------------- 自動按分仕訳の実行 ---------------- */
// 現行の［F7 自動按分］（マニュアル p.108）に合わせる（確認メモ #295）。
//   按分元の金額入力（自動按分仕訳の選択・年月日・総金額）→ 伝票確認画面（1 枚ずつ。金額欄に「按分率 20.00%」「按分残 80.00%」）→［終わり］で登録
/** 自動按分仕訳の形式から、登録する伝票の形式 */
export const ALLOC_FORMAT: Record<JournalTemplate['form'], EntryFormat> = { 伝票式: '伝票入力', 単一式: '単一入力', 振替伝票式: '振替入力', 振替単一式: '振替単一' };
const pageShares = (t: AllocationTemplate) => allocationPages(t).map((p) => `${p.division.split(' ')[1] ?? p.division} ${p.entries.map((e) => shareText(e.share)).join('・')}`).join('／');
export function AllocationRunModal({ open, onClose, accent, onRegister, onNew }: { open: boolean; onClose: () => void; accent: string; onRegister: (vs: AllocatedVoucher[], date: string, t: AllocationTemplate, term?: '決算' | '予備') => void; onNew?: () => void }) {
  const s = useSession();
  const [step, setStep] = useState(0);
  const [tid, setTid] = useState(s.allocations[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  // 年月日は他の画面と同じく年・月・日の欄に分ける（確認メモ #509）
  const [y, setY] = useState('8');
  const [m, setM] = useState('8');
  const [d, setD] = useState('20');
  const [dateErr, setDateErr] = useState('');
  const em = parseEntryDate(y, m);
  const dn = parseInt(d.normalize('NFKC'), 10);
  const date = em.ok ? `${em.month}/${dn}` : '';
  const dateText = `令和${y}年 ${m}月${d}日`;
  /** 年月日を確かめてから次へ進む */
  const checkDate = () => {
    if (!em.ok) { setDateErr(`年と月を確認してください。入力できるのは、${ENTRY_DATE_RANGE}です。`); focusId('alloc-month'); return false; }
    if (!(dn >= 1 && dn <= 31)) { setDateErr('日を 1〜31 で入力してください。'); focusId('alloc-day'); return false; }
    setDateErr('');
    return true;
  };
  const [skip, setSkip] = useState(false);
  const t = s.allocations.find((x) => x.id === tid);
  const vs = t && amount ? allocate(t, toInt(amount)) : [];
  const transfer = t ? isTransferForm(t.form) : false;
  const [idx, setIdx] = useState(0);
  const v = vs[idx];
  const reset = () => { setStep(0); setAmount(''); setIdx(0); };
  const finish = () => { if (t) onRegister(vs, date, t, em.term); reset(); onClose(); };
  const amt = (n: number, note: string, color: string) => <div style={{ textAlign: 'right' }}><div style={{ fontSize: 15, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{yen(n)}</div><div style={{ fontSize: 11.5, color, fontWeight: 700 }}>{note}</div></div>;
  return (
    <Modal open={open} onClose={() => { reset(); onClose(); }} width={step === 0 ? 660 : 820} title={step === 0 ? '自動按分仕訳 ― 按分元の金額入力' : '自動按分仕訳 ― 伝票確認画面'} strict>
      <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        {step === 0 ? (
          <>
            <Field label="自動按分仕訳の選択"><div style={{ display: 'flex', gap: 8 }}><select data-alloc-pick value={tid} onChange={(e) => setTid(e.target.value)} style={input}>{s.allocations.map((a) => <option key={a.id} value={a.id}>{a.name}（{a.form}・伝票 {allocationPages(a).length} 枚）</option>)}</select>{onNew && <button type="button" className="btn-outline" onClick={onNew} style={{ ...btn(accent, false, true), flex: 'none' }}>＋ 新規登録</button>}</div></Field>
            {t && <div data-alloc-summary style={{ fontSize: 13, color: '#5b6773', lineHeight: 1.7 }}>按分：{pageShares(t)}</div>}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="年月日">
                <div data-alloc-date style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, flexWrap: 'wrap' }}>
                  令和
                  <input id="alloc-year" className="field-input" aria-label="年" inputMode="numeric" value={y} onChange={(e) => { setDateErr(''); setY(e.target.value.normalize('NFKC').replace(/\D/g, '').slice(0, 2)); }} style={{ ...numInput, width: 46, padding: '8px 6px', textAlign: 'center' }} />年
                  <input id="alloc-month" className="field-input" aria-label="月" inputMode="numeric" value={m} onChange={(e) => { setDateErr(''); setM(e.target.value.normalize('NFKC').replace(/\D/g, '').slice(0, 2)); }} style={{ ...numInput, width: 46, padding: '8px 6px', textAlign: 'center' }} />月
                  <input id="alloc-day" className="field-input" aria-label="日" inputMode="numeric" value={d} onChange={(e) => { setDateErr(''); setD(e.target.value.normalize('NFKC').replace(/\D/g, '').slice(0, 2)); }} style={{ ...numInput, width: 46, padding: '8px 6px', textAlign: 'center' }} />日
                  <EntryMonthNote month={m} year={y} />
                </div>
              </Field>
              <Field label="按分元となる金額（総金額）"><input className="field-input ring" data-alloc-amount value={amount ? yen(toInt(amount)) : ''} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" placeholder="0" style={{ ...numInput, fontSize: 18, fontWeight: 700 }} /></Field>
            </div>
            {dateErr && <div data-alloc-date-error role="alert" style={{ padding: '8px 12px', borderRadius: 8, background: '#fdecea', border: '1px solid #f1c4bd', color: '#c0392b', fontSize: 14 }}>{dateErr}</div>}
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, cursor: 'pointer' }}><input type="checkbox" data-alloc-skip checked={skip} onChange={(e) => setSkip(e.target.checked)} style={{ width: 16, height: 16 }} />確認画面を表示しないで実行する</label>
            <Notice>OK を押すと、按分率に従って伝票を作成し、1 枚ずつ金額を確認してから登録します（端数処理：{t?.rounding}）。伝票は自動按分仕訳の形式（{t?.form}）で登録します。</Notice>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => { reset(); onClose(); }} style={btn()}>中止</button><button type="button" className="submit-btn" data-alloc-ok disabled={!amount || !t} onClick={() => { if (!checkDate()) return; if (skip) finish(); else setStep(1); }} style={{ ...btn(accent, true), opacity: amount && t ? 1 : 0.5 }}>OK</button></div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 14, color: '#22303c' }}>自動按分により伝票 <b>{vs.length}</b> 枚を作成します。</div>
            {v && (
              <div data-alloc-confirm-page={idx + 1} style={{ border: '1px solid #e2e8ee', borderRadius: 12, padding: 16, background: '#fbfcfd' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14, color: '#8290a0', marginBottom: 8 }}><span>伝票入力区分：<b style={{ color: '#22303c' }}>{v.division}</b>　{t?.form}</span><span>{dateText}</span></div>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr><th style={{ ...TH, width: 30 }}>#</th><th style={TH}>借方科目</th>{transfer && <th style={{ ...TH, width: 130, textAlign: 'right' }}>借方金額</th>}<th style={TH}>貸方科目</th>{transfer && <th style={{ ...TH, width: 130, textAlign: 'right' }}>貸方金額</th>}<th style={TH}>摘要</th>{!transfer && <th style={{ ...TH, width: 140, textAlign: 'right' }}>金額</th>}</tr></thead>
                  <tbody>{v.rows.map((r, i) => (
                    <tr key={i}>
                      <td style={TD}>{i + 1}</td>
                      <td style={TD}>{r.kari || <span style={{ color: '#9aa5b1' }}>―</span>}</td>
                      {transfer && <td style={TD}>{r.kari ? amt(r.amount, r.note, '#2c5f9e') : null}</td>}
                      <td style={TD}>{r.kashi || <span style={{ color: '#9aa5b1' }}>―</span>}</td>
                      {transfer && <td style={TD}>{r.kashi ? amt(r.kashiAmount, r.kashiNote, '#b0426a') : null}</td>}
                      <td style={{ ...TD, fontSize: 14 }}>{r.tekiyo}{r.gyosha && <span style={{ color: '#8290a0' }}>　{r.gyosha}</span>}</td>
                      {!transfer && <td style={TD}>{amt(r.amount, r.note, '#2c5f9e')}</td>}
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}><tbody>{vs.map((x, i) => <tr key={i} onClick={() => setIdx(i)} style={{ background: i === idx ? '#fff8d6' : 'transparent', cursor: 'pointer' }}><td style={{ ...TD, fontSize: 14 }}>{i + 1}枚目</td><td style={{ ...TD, fontSize: 14 }}>{x.division}</td><td style={{ ...TD, fontSize: 14 }}>{x.rows.map((r) => r.kari || r.kashi).join('、')}</td><td style={{ ...NUM, fontSize: 14 }}>{yen(x.rows.reduce((a, r) => a + (r.kari ? r.amount : 0), 0))}</td></tr>)}<tr style={{ background: '#f3f6f9' }}><td style={{ ...TD, fontWeight: 700 }} colSpan={3}>借方の合計</td><td style={{ ...NUM, fontWeight: 700 }}>{yen(vs.reduce((a, x) => a + x.rows.reduce((b, r) => b + (r.kari ? r.amount : 0), 0), 0))}</td></tr></tbody></table>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button type="button" data-alloc-prev onClick={() => (idx > 0 ? setIdx(idx - 1) : setStep(0))} style={btn()}>＜ 戻る</button>
              <span data-alloc-confirm-no style={{ fontSize: 14, fontWeight: 700, color: '#5b6773', fontVariantNumeric: 'tabular-nums' }}>{idx + 1} ／ {vs.length}</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => { reset(); onClose(); }} style={btn()}>キャンセル</button>
                {idx < vs.length - 1 ? <button type="button" className="submit-btn" data-alloc-next onClick={() => setIdx((i) => i + 1)} style={btn(accent, true)}>次へ ＞</button> : <button type="button" className="submit-btn" data-alloc-finish onClick={finish} style={btn(accent, true)}>終わり（{vs.length}枚を登録）</button>}
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------------- 特殊金額入力（金額の先頭に「＋」） ---------------- */
export function SpecialAmountModal({ open, total, account, onClose, accent, onOk }: { open: boolean; total: number; /** 按分率を引く科目。科目ごとの設定がなければ共通の按分率を使う（確認メモ #179） */ account?: string; onClose: () => void; accent: string; onOk: (parts: { division: string; amount: number }[]) => void }) {
  const s = useSession();
  const sp = specialRatesOf(s, account ?? '');
  const [parts, setParts] = useState<number[]>(() => splitSpecialAmount(s, account ?? '', total).map((p) => p.amount));
  /** 自動で調整する行＝端数の加算先区分 */
  const last = Math.max(0, sp.rates.findIndex((r) => r.division === sp.roundTo));
  const fixed = parts.map((p, i) => (i === last ? total - parts.reduce((a, b, k) => (k === last ? a : a + b), 0) : p));
  const ok = fixed.every((v) => v >= 0);
  return (
    <Modal open={open} onClose={onClose} width={520} title="特殊金額入力（区分別の金額）" strict>
      <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        <Notice>金額 <b>{yen(total)}</b> 円を、配下の伝票入力区分に按分します。{sp.byAccount ? <>科目「<b>{account}</b>」の按分率</> : '共通の按分率'}（設定「仕訳辞書」→「特殊金額の按分率」）を初期値として表示しています。端数は<b>端数の加算先区分（{sp.roundTo}）</b>に加算し、合計が一致するよう調整します。</Notice>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={TH}>伝票入力区分</th><th style={{ ...TH, textAlign: 'right', width: 80 }}>按分率</th><th style={{ ...TH, textAlign: 'right', width: 170 }}>金額</th></tr></thead>
          <tbody>{sp.rates.map((r, i) => <tr key={r.division} data-special-part={i === last ? 'round' : 'part'}><td style={TD}>{r.division}{i === last && <span style={{ marginLeft: 8, padding: '1px 7px', borderRadius: 8, background: '#eef2f5', color: '#5b6773', fontSize: 12, fontWeight: 700 }}>端数の加算先</span>}</td><td style={NUM}>{r.rate}%</td><td style={NUM}>{i === last ? <b style={{ color: fixed[i] < 0 ? '#c0392b' : '#22303c' }}>{yen(fixed[i])}</b> : <input className="field-input ring" value={yen(parts[i])} onChange={(e) => setParts((p) => p.map((v, k) => (k === i ? toInt(e.target.value) : v)))} inputMode="numeric" style={{ ...numInput, padding: '4px 8px' }} />}</td></tr>)}
            <tr style={{ background: '#f3f6f9' }}><td style={{ ...TD, fontWeight: 700 }} colSpan={2}>合計</td><td style={{ ...NUM, fontWeight: 700 }}>{yen(fixed.reduce((a, b) => a + b, 0))}</td></tr></tbody></table>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={onClose} style={btn()}>中止</button><button type="button" className="submit-btn" disabled={!ok} onClick={() => onOk(sp.rates.map((r, i) => ({ division: r.division, amount: fixed[i] })))} style={{ ...btn(accent, true), opacity: ok ? 1 : 0.5 }}>OK（{sp.rates.length}枚の伝票を作成）</button></div>
      </div>
    </Modal>
  );
}

/* ---------------- 決算附属明細書への登録（伝票入力時の監視） ---------------- */
//   登録した伝票の行のうち、監視する科目（寄附金・補助金・基本金・繰入金）を使う行を、1つの画面で「1/2」「2/2」と切り替えて入力する（確認メモ #419）。
//   4形式（仕訳伝票・単一・振替伝票・振替単一）で共通。［終了］は最後の行まで進むと押せる。［キャンセル］はすべての行を登録せずに終える。
//   寄附金収益明細書は、現行の登録画面に合わせて 受領年月日・寄附金額（表示）、寄附者の属性・区分（一覧から選ぶ）、うち基本金組入額 を入力する
//   （確認メモ #418。Windows の現行画面で確認 11/26：初期値 法人の役職員／経常／0、基本金組入額は寄附金額まで）。
export interface StatementItem { label: string; kari: string; kashi: string; tekiyo: string; amount: number; /** 伝票の日付（例 8/31） */ date: string; /** 入力区分（例 002 保育事業） */ division: string; /** 伝票の何行目か（複数行の形式） */ row?: number }
/** 登録した伝票の行から、明細書へ連動する行を拾う（金額のある行だけ。行ごとに1件） */
export function statementItems(date: string, division: string, rows: { kari: string; kashi: string; tekiyo: string; amount: number }[]): StatementItem[] {
  const out: StatementItem[] = [];
  rows.forEach((r, i) => {
    const w = watchedStatement(r.kari, r.kashi);
    if (w && r.amount > 0) out.push({ label: w.label, kari: r.kari, kashi: r.kashi, tekiyo: r.tekiyo, amount: r.amount, date, division, row: rows.length > 1 ? i + 1 : undefined });
  });
  return out;
}
/** 明細書への登録の流れ：start(items) で開き、終了するとトーストで結果を出す。onFinish は登録・中止のどちらでも最後に呼ぶ（伝票の訂正を閉じる。確認メモ #458） */
export function useStatementFlow(accent: string, toast: (m: string) => void, onFinish?: () => void) {
  const [items, setItems] = useState<StatementItem[]>([]);
  const node = (
    <AttachedStatementModal
      items={items}
      accent={accent}
      onClose={() => { if (items.length) toast('明細書には登録しませんでした'); setItems([]); onFinish?.(); }}
      onDone={(reg, rows, kokko) => {
        // 寄附金収益明細書は、別紙の明細入力に1件ずつ追加する（確認メモ #419）
        if (rows.length) addDonations(rows);
        // 国庫補助金等特別積立金明細書も同じく追加する（確認メモ #501）
        if (kokko.length) addKokko(kokko);
        const labels = [...new Set(items.map((x) => x.label))].join('・');
        toast(reg > 0 ? `${labels}に ${reg} 件登録しました` : '明細書には登録しませんでした');
        setItems([]);
        onFinish?.();
      }}
    />
  );
  return { start: (list: StatementItem[]) => setItems(list), node, active: items.length > 0 };
}
interface StatementEntry {
  reg: boolean; attr: string; kind: string; kihon: string; purpose: string;
  /** 補助金事業等収益明細書（確認メモ #451〜#453）：交付金額・利用者からの収益（明細による集計）、区分、うち国庫補助金等、
   *  交付金額として登録／利用者からの収益として登録（科目・交付目的による集計）、交付団体及び交付の目的（交付目的による集計） */
  grantAmt: string; userAmt: string; kubun: string; kokko: string; as: '交付金額' | '利用者からの収益'; grant: string;
  /** 事業区分間及び拠点区分間繰入金明細書：繰入金の財源（「その他」のときだけ fundOther に入力。確認メモ #459） */
  fund: string; fundOther: string;
}
/** 繰入金の財源の選択肢（確認メモ #459） */
const KURII_FUNDS = ['介護保険収入', '運用収入', '前期末支払資金残高', 'その他'];
/** 補助金の区分：伝票の行の科目のうち、補助金事業等収益明細書の設定でチェックした科目 */
const hojoKubunOf = (it: StatementItem) => { const k = getHojoConf().kubuns; return [it.kashi, it.kari].find((a) => k.includes(a)) ?? k[0] ?? it.kashi; };
const grantLabel = (g: Grant) => [g.org, g.purpose].filter(Boolean).join('　');
const newEntry = (it?: StatementItem): StatementEntry => {
  const kubun = it ? hojoKubunOf(it) : '';
  const g = getHojoConf().grants.find((x) => x.kubun === kubun);
  return { reg: true, attr: DONOR_ATTRS[0], kind: DONATION_KINDS[0], kihon: '0', purpose: '', grantAmt: it ? yen(it.amount) : '0', userAmt: '0', kubun: it?.label === '国庫補助金等特別積立金明細書' ? KOKKO_KINDS[0] : kubun, kokko: '0', as: '交付金額', grant: g ? grantLabel(g) : '', fund: KURII_FUNDS[0], fundOther: '' };
};
/** 受領年月日（会計年度の 1〜3月は翌年） */
function receivedDate(fy: string, date: string) {
  const y = parseInt(fy.replace(/[^0-9]/g, ''), 10) || 8;
  const [m, d] = date.split('/').map((x) => parseInt(x, 10));
  return `令和${m <= 3 ? y + 1 : y}年${m}月${d}日`;
}
export function AttachedStatementModal({ items, onClose, onDone, accent }: { items: StatementItem[]; onClose: () => void; onDone: (registered: number, donations: DonationRow[], kokko: KokkoRow[]) => void; accent: string }) {
  const s = useSession();
  const [idx, setIdx] = useState(0);
  // 対象が決まった状態で開くとき（伝票の訂正から。確認メモ #458）も入力欄の初期値を作る
  const [vals, setVals] = useState<StatementEntry[]>(() => items.map((it) => newEntry(it)));
  const [prev, setPrev] = useState(items);
  if (prev !== items) { setPrev(items); setIdx(0); setVals(items.map(newEntry)); }
  const cur = items[idx];
  const v = vals[idx];
  if (!cur || !v) return null;
  const set = (p: Partial<StatementEntry>) => setVals((list) => list.map((x, i) => (i === idx ? { ...x, ...p } : x)));
  const kifu = cur.label === '寄附金収益明細書';
  const kurii = cur.label === '事業区分間及び拠点区分間繰入金明細書';
  const hojo = cur.label === '補助金事業等収益明細書';
  const kokkoItem = cur.label === '国庫補助金等特別積立金明細書';
  const hc = getHojoConf();
  const last = idx === items.length - 1;
  /** うち基本金組入額は 0 から寄附金額まで */
  const errOf = (it: StatementItem, e: StatementEntry) => {
    if (!e.reg) return '';
    if (it.label === '寄附金収益明細書') return toInt(e.kihon) > it.amount ? '寄附金額を超える金額は設定できません。' : '';
    if (it.label === '事業区分間及び拠点区分間繰入金明細書') return e.fund === 'その他' && !e.fundOther.trim() ? '繰入金の財源に「その他」を選んだときは、財源を入力してください。' : '';
    if (it.label === '補助金事業等収益明細書') {
      const m = getHojoConf().method;
      // 明細による集計：交付金額と利用者からの収益の合計は、受領した金額と一致させる（確認メモ #451）
      if (m === '明細による集計' && toInt(e.grantAmt) + toInt(e.userAmt) !== it.amount) return `交付金額と利用者からの収益の合計を、受領した金額（${yen(it.amount)} 円）に合わせてください。`;
      const cap = m === '明細による集計' ? toInt(e.grantAmt) : it.amount;
      if (toInt(e.kokko) > cap) return m === '明細による集計' ? 'うち国庫補助金等は、交付金額を超えて設定できません。' : 'うち国庫補助金等は、受領した金額を超えて設定できません。';
    }
    return '';
  };
  const err = errOf(cur, v);
  /** 補助金事業等収益明細書は、別紙の明細データに1件ずつ追加する（確認メモ #524）。Seq は登録した伝票の番号 */
  const finishHojo = () => {
    const m = getHojoConf().method;
    const seq = String(getVouchers().reduce((a, x) => Math.max(a, x.seq ?? 0), 0));
    addHojo(items.flatMap((it, i) => {
      const e = vals[i];
      if (it.label !== '補助金事業等収益明細書' || !e.reg) return [];
      const meisai = m === '明細による集計';
      const asGrant = e.as === '交付金額';
      return [{ acct: e.kubun, division: it.division.replace(/^\d+\s*/, ''), month: `${parseInt(it.date, 10)}月`, seq, kubun: '保育事業', purpose: m === '交付目的による集計' ? e.grant : meisai ? e.purpose.trim() : '', kind: meisai || asGrant ? '交付金額' : '利用者からの収益', grant: meisai ? toInt(e.grantAmt) : asGrant ? it.amount : 0, user: meisai ? toInt(e.userAmt) : asGrant ? 0 : it.amount, kokko: toInt(e.kokko) }];
    }));
  };
  const firstErr = items.findIndex((it, i) => !!errOf(it, vals[i]));
  const lbl: CSSProperties = { fontSize: 14, color: '#5b6773', whiteSpace: 'nowrap' };
  const shown: CSSProperties = { fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums' };
  return (
    <Modal open onClose={onClose} width={600} title={`${cur.label}への登録`} strict>
      <div data-stmt-dialog style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <span>登録した伝票を、{s.fiscalYear}の{cur.label}へ追加します。</span>
          <HelpTip style={{ marginLeft: 'auto' }} text={['初期は、すべての金額を「登録する」にしています', '［キャンセル］で、すべての金額を明細書に登録せずに終了します', '［終了］は最後の金額まで進むと押せます']} />
        </div>
        <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: 12, fontSize: 14 }}>
          {cur.row && <span style={{ fontSize: 12, color: '#7a8794', marginRight: 8 }}>{cur.row}行目</span>}
          <b>{cur.kari}</b> ／ <b>{cur.kashi}</b>　{cur.tekiyo}
        </div>
        <div role="radiogroup" style={{ display: 'grid', gap: 6, fontSize: 14 }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" checked={v.reg} onChange={() => set({ reg: true })} />この金額を、{cur.label}データに登録する</label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" checked={!v.reg} onChange={() => set({ reg: false })} />この金額を、{cur.label}データに登録しない</label>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', alignItems: 'center', gap: '10px 14px' }}>
          <span style={lbl}>受領年月日</span><span style={shown}>{receivedDate(s.fiscalYear, cur.date)}</span>
          <span style={lbl}>{kifu ? '寄附金額' : hojo ? '受領した金額' : '金額'}</span><span style={shown}>{yen(cur.amount)} 円</span>
          {kifu ? (
            <>
              <span style={lbl}>寄附者の属性</span>
              <select data-stmt-attr className="field-input" disabled={!v.reg} value={v.attr} onChange={(e) => set({ attr: e.target.value })} style={{ ...input, width: 220, opacity: v.reg ? 1 : 0.5 }}>{DONOR_ATTRS.map((o) => <option key={o}>{o}</option>)}</select>
              <span style={lbl}>区分</span>
              <select data-stmt-kind className="field-input" disabled={!v.reg} value={v.kind} onChange={(e) => set({ kind: e.target.value })} style={{ ...input, width: 220, opacity: v.reg ? 1 : 0.5 }}>{DONATION_KINDS.map((o) => <option key={o}>{o}</option>)}</select>
              <span style={lbl}>うち基本金組入額</span>
              <input data-stmt-kihon className="field-input" inputMode="numeric" disabled={!v.reg} value={v.kihon} onChange={(e) => set({ kihon: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => set({ kihon: yen(toInt(v.kihon)) })} aria-invalid={!!err} style={{ ...numInput, width: 220, opacity: v.reg ? 1 : 0.5, borderColor: err ? '#c0392b' : undefined }} />
            </>
          ) : hojo ? (
            <>
              <span style={lbl}>集計方法</span><span data-stmt-hojo-method style={{ fontSize: 14, color: '#5b6773' }}>{hc.method}<span style={{ fontSize: 12, color: '#9aa5b1', marginLeft: 8 }}>決算附属明細書の設定で変更します</span></span>
              {hc.method === '明細による集計' ? (
                <>
                  <span style={lbl}>交付団体及び交付の目的</span>
                  <input data-stmt-grant-text className="field-input" disabled={!v.reg} value={v.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="例：○○市　延長保育事業" style={{ ...input, opacity: v.reg ? 1 : 0.5 }} />
                  <span style={lbl}>区分</span>
                  <select data-stmt-kubun className="field-input" disabled={!v.reg} value={v.kubun} onChange={(e) => set({ kubun: e.target.value })} style={{ ...input, width: 260, opacity: v.reg ? 1 : 0.5 }}>{(hc.kubuns.includes(v.kubun) ? hc.kubuns : [v.kubun, ...hc.kubuns]).map((o) => <option key={o}>{o}</option>)}</select>
                  <span style={lbl}>交付金額</span>
                  <input data-stmt-grant-amt className="field-input" inputMode="numeric" disabled={!v.reg} value={v.grantAmt} onChange={(e) => set({ grantAmt: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => set({ grantAmt: yen(toInt(v.grantAmt)) })} style={{ ...numInput, width: 220, opacity: v.reg ? 1 : 0.5 }} />
                  <span style={lbl}>利用者からの収益</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <input data-stmt-user-amt className="field-input" inputMode="numeric" disabled={!v.reg} value={v.userAmt} onChange={(e) => set({ userAmt: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => set({ userAmt: yen(toInt(v.userAmt)) })} style={{ ...numInput, width: 220, opacity: v.reg ? 1 : 0.5 }} />
                    <span style={{ fontSize: 12, color: toInt(v.grantAmt) + toInt(v.userAmt) === cur.amount ? '#8290a0' : '#b03a2e' }}>合計 {yen(toInt(v.grantAmt) + toInt(v.userAmt))} 円</span>
                  </span>
                </>
              ) : (
                <>
                  <span style={lbl}>登録のしかた</span>
                  <span role="radiogroup" aria-label="登録のしかた" style={{ display: 'flex', gap: 16, fontSize: 14, opacity: v.reg ? 1 : 0.5 }}>
                    {(['交付金額', '利用者からの収益'] as const).map((o) => <label key={o} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" data-stmt-as={o} disabled={!v.reg} checked={v.as === o} onChange={() => set({ as: o })} />{o}として登録</label>)}
                  </span>
                  {hc.method === '交付目的による集計' && (() => {
                    const list = hc.grants.filter((g) => g.kubun === v.kubun).map(grantLabel);
                    return (
                      <>
                        <span style={lbl}>交付団体及び交付の目的</span>
                        {list.length ? <select data-stmt-grant className="field-input" disabled={!v.reg} value={v.grant} onChange={(e) => set({ grant: e.target.value })} style={{ ...input, opacity: v.reg ? 1 : 0.5 }}>{(list.includes(v.grant) || !v.grant ? list : [v.grant, ...list]).map((o) => <option key={o}>{o}</option>)}</select>
                          : <span style={{ fontSize: 12, color: '#b03a2e' }}>「{v.kubun}」の交付団体及び交付の目的が登録されていません（決算附属明細書の設定で登録します）。</span>}
                      </>
                    );
                  })()}
                </>
              )}
              <span style={lbl}>うち国庫補助金等</span>
              <input data-stmt-kokko className="field-input" inputMode="numeric" disabled={!v.reg} value={v.kokko} onChange={(e) => set({ kokko: e.target.value.replace(/[^0-9,]/g, '') })} onBlur={() => set({ kokko: yen(toInt(v.kokko)) })} aria-invalid={!!err} style={{ ...numInput, width: 220, opacity: v.reg ? 1 : 0.5, borderColor: err ? '#c0392b' : undefined }} />
            </>
          ) : kokkoItem ? (
            <>
              {/* 国庫補助金等特別積立金明細書：区分並びに積立・取崩の事由と補助金の種類。積立か取崩かは科目で決まる（確認メモ #501） */}
              <span style={lbl}>積立・取崩</span><span data-stmt-kokko-side style={shown}>{kokkoSide(cur.kari, cur.kashi)}</span>
              <span style={lbl}>区分並びに積立・取崩の事由</span>
              <input data-stmt-kokko-reason className="field-input" disabled={!v.reg} value={v.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="例：園舎建設" style={{ ...input, opacity: v.reg ? 1 : 0.5 }} />
              {/* 取崩額（サービス活動・特別増減）の科目を使う伝票では、補助金の種類を出さない（確認メモ #514） */}
              {kokkoSide(cur.kari, cur.kashi) === '積立' && <><span style={lbl}>補助金の種類</span>
              <span role="radiogroup" aria-label="補助金の種類" data-stmt-kokko-kind style={{ display: 'flex', alignItems: 'center', gap: '4px 16px', flexWrap: 'wrap', fontSize: 14, opacity: v.reg ? 1 : 0.5 }}>{KOKKO_KINDS.map((o) => <label key={o} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" data-stmt-kokko-kind-opt={o} disabled={!v.reg} checked={v.kubun === o} onChange={() => set({ kubun: o })} />{o}</label>)}</span></>}
            </>
          ) : kurii ? (
            <>
              {/* 繰入金明細書：「使用目的等」と「繰入金の財源」（その他を選んだときだけ文字を入力できる。確認メモ #459） */}
              <span style={lbl}>使用目的等</span>
              <input data-stmt-kurii-purpose className="field-input" disabled={!v.reg} value={v.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="例：本部運営費" style={{ ...input, opacity: v.reg ? 1 : 0.5 }} />
              <span style={lbl}>繰入金の財源</span>
              <span role="radiogroup" aria-label="繰入金の財源" style={{ display: 'flex', alignItems: 'center', gap: '4px 16px', flexWrap: 'wrap', fontSize: 14, opacity: v.reg ? 1 : 0.5 }}>
                {KURII_FUNDS.map((o) => <label key={o} style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" data-stmt-fund={o} disabled={!v.reg} checked={v.fund === o} onChange={() => set({ fund: o })} />{o}</label>)}
                <input data-stmt-fund-other className="field-input" aria-label="繰入金の財源（その他）" disabled={!v.reg || v.fund !== 'その他'} value={v.fundOther} onChange={(e) => set({ fundOther: e.target.value })} placeholder="その他の財源" style={{ ...input, width: 220, opacity: v.reg && v.fund === 'その他' ? 1 : 0.5 }} />
              </span>
            </>
          ) : (
            <>
              <span style={lbl}>明細書に出す内容</span>
              <input className="field-input" disabled={!v.reg} value={v.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="例：市区町村補助金／延長保育事業" style={{ ...input, opacity: v.reg ? 1 : 0.5 }} />
            </>
          )}
        </div>
        {err && <Notice tone="warn">{err}</Notice>}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {items.length > 1 && (
            <>
              <button type="button" disabled={idx === 0} onClick={() => setIdx(idx - 1)} style={{ ...btn(), opacity: idx === 0 ? 0.5 : 1 }}>戻る</button>
              <span data-stmt-count style={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums', minWidth: 48, textAlign: 'center' }}>{idx + 1}／{items.length}</span>
              <button type="button" disabled={last} onClick={() => setIdx(idx + 1)} style={{ ...btn(), opacity: last ? 0.5 : 1 }}>次へ</button>
            </>
          )}
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
            <button type="button" onClick={onClose} style={btn()}>キャンセル</button>
            <button type="button" className="submit-btn" disabled={!last || firstErr >= 0} title={!last ? '最後の金額まで進むと押せます' : firstErr >= 0 ? `${firstErr + 1}件目の金額を直してください` : undefined} onClick={() => { finishHojo(); onDone(vals.filter((x) => x.reg).length, items.flatMap((it, i) => (it.label === '寄附金収益明細書' && vals[i].reg ? [{ date: receivedDate(s.fiscalYear, it.date), attr: vals[i].attr, kind: vals[i].kind, amount: it.amount, kihon: toInt(vals[i].kihon), division: it.division }] : [])), items.flatMap((it, i) => (it.label === '国庫補助金等特別積立金明細書' && vals[i].reg ? [{ reason: vals[i].purpose.trim(), kind: kokkoSide(it.kari, it.kashi) === '取崩' ? '' : vals[i].kubun, add: kokkoSide(it.kari, it.kashi) === '積立' ? it.amount : 0, take: kokkoSide(it.kari, it.kashi) === '取崩' ? it.amount : 0 }] : []))); }} style={{ ...btn(accent, true), opacity: !last || firstErr >= 0 ? 0.5 : 1 }}>終了</button>
          </span>
        </div>
      </div>
    </Modal>
  );
}

export const chipStyle = (on: boolean, accent: string): CSSProperties => ({ padding: '6px 14px', fontSize: 14, fontWeight: 600, borderRadius: 20, cursor: 'pointer', fontFamily: 'inherit', whiteSpace: 'nowrap', background: on ? accent : '#fff', color: on ? '#fff' : '#5b6773', border: '1px solid ' + (on ? accent : '#cfd8e0') });

/* ------------------------------------------------------------------ */
/* 4形式共通：機能ボタン・ショートカット・付随ダイアログ                 */
/*   ファンクションキーは使わず、機能を性質ごとにまとめて常に表示する。    */
/*   ショートカットは Alt＋英数字で、どの入力欄にいても同じ機能が動く。   */
/* ------------------------------------------------------------------ */
export interface EntryFlags { check: boolean; fusen: FusenColor; shohyo: boolean }
export interface EntryToolsOptions {
  format: EntryFormat;
  accent: string;
  /** 形式の切替・画面問合・処理終了の遷移先。未指定のときは切替を出さない */
  onNavigate?: (label: string) => void;
  toast: (m: string) => void;
  /** 入力中の内容があるか（中止・形式切替・画面移動の確認に使う） */
  dirty: boolean;
  service: string;
  month: string;
  day: string;
  /** 入力中（対象行）の科目：残高照会の先頭表示に使う */
  kari: string;
  kashi: string;
  /** 入力中の内容（自動按分の新規登録の初期値） */
  lines: TemplateLine[];
  /** 複数行の形式か（行追加・行挿入・行削除を出す） */
  multiRow: boolean;
  /** 行の操作の対象（例 '2行目'） */
  rowLabel: string;
  flags: EntryFlags;
  onFlags: (p: Partial<EntryFlags>) => void;
  fundMode: FundMode;
  onFundMode: (m: FundMode) => void;
  onSubmit: () => void;
  /** 入力中の伝票を破棄（確認後に呼ばれる） */
  onCancel: () => void;
  onRowAdd?: () => void;
  onRowInsert?: () => void;
  onRowDelete?: () => void;
  internal: boolean;
  onInternal: () => void;
  /** 内部取引にする側。指定した画面は「なし／借方／貸方」の 3 択で表示する（確認メモ #186） */
  internalSide?: InternalSide;
  onInternalSide?: (s: InternalSide) => void;
  /** 内部取引スイッチの id と、スイッチで Enter を押したときの移動先 */
  internalId?: string;
  onInternalNext?: () => void;
  /** 登録できないエラーがある（登録ボタンをグレーにする） */
  blocked?: boolean;
  /** 内部取引科目を使っているため、内部取引スイッチを自動でオンに固定する */
  internalLocked?: boolean;
  /** 入力補助に［内部取引］ボタンを出さない（振替単一形式は行ごとに内部取引を入力するため。11/26 鈴木さん指示） */
  noInternalButton?: boolean;
  /** 自動按分などで登録した仕訳の id（一覧の強調表示用） */
  /** 伝票を削除したあと（削除した伝票の id。画面内の一覧から消すのに使う） */
  onDeleted?: (ids: number[]) => void;
  onRegistered?: (ids: number[]) => void;
  /** 伝票日付の年（令和）。指定した画面は年も入力できる（確認メモ #184 の修正） */
  year?: string;
  /** カレンダーで日付を選んだとき（year を指定した画面には年も渡す） */
  onPickDate: (month: string, day: string, year?: string) => void;
  /** 参照パネルを開く（画面問合の先頭に出す） */
  onOpenPanel?: () => void;
  /** 伝票登録ボタンの id（Enter 送りの最後にフォーカスする） */
  submitId: string;
  /** Enter 送りの順序（キーボード操作一覧に表示） */
  enterOrder: string;
}

/* ---------------- 入力区分の欄（確認メモ #157／#181／#182） ---------------- */
/** 入力区分で起動中は固定表示。親区分で起動中（入力権限あり）は、その親区分に属する入力区分から選ぶ */
export function EntryDivisionField({ ctl, id, disabled, onCommit }: { ctl: EntryDivisionCtl; id?: string; disabled?: boolean; onCommit?: () => void }) {
  const sp = ctl.division.indexOf(' ');
  const code = sp > 0 ? ctl.division.slice(0, sp) : '';
  const name = sp > 0 ? ctl.division.slice(sp + 1) : ctl.division;
  if (ctl.fixed || disabled) {
    return (
      <span className="pp-ro pp-ro-fill" data-entry-division="fixed" title={ctl.fixed && ctl.options.length ? '入力区分で起動中のため固定です。入力区分は、画面上部の区分の選択で切り替えます' : undefined} style={{ gap: 8, fontSize: 14, color: '#22303c', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {code && <span className="pp-num" style={{ fontSize: 14, color: '#7a8794' }}>{code}</span>}
        <span>{name}</span>
      </span>
    );
  }
  return (
    <select id={id} className="ef-input pp-input" data-entry-division="select" aria-label="入力区分" value={ctl.division} onChange={(e) => ctl.setDivision(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onCommit?.(); } }} title="起動中の親区分に属する入力区分から選びます" style={{ width: '100%', height: 34, padding: '0 8px', fontSize: 14, fontFamily: 'inherit', color: '#22303c' }}>
      {ctl.options.map((d) => <option key={d} value={d}>{d}</option>)}
    </select>
  );
}
/** 伝票日付の表示（決算月・翌年度の予備月は注記つき。確認メモ #184）。year を渡すと「令和◯年」から表示する */
export function entryDateText(month: string, day: string, year?: string): string {
  const d = parseInt(day, 10) || day;
  if (year !== undefined) {
    const em = parseEntryDate(year, month);
    if (!em.ok) return `令和${year}年${month}月${d}日`;
    return `令和${year}年${em.month}月${d}日${em.term === '決算' ? '（決算月）' : em.term === '予備' ? '（翌年度の予備月）' : ''}`;
  }
  const em = parseEntryMonth(month);
  if (!em.ok) return `${month}月${d}日`;
  return `${em.term === '決算' ? '決算月（3月）' : em.term === '予備' ? `翌年${em.month}月（予備月）` : `${em.month}月`}${d}日`;
}

export function useEntryTools(o: EntryToolsOptions) {
  const sess = useSession();
  // 予備月（翌年4〜6月）の伝票も含めて扱う（確認メモ #184）。残高には当年度の伝票だけを渡す
  const vouchers = useVouchers(true);
  const current = useMemo(() => vouchers.filter((v) => v.term !== '予備'), [vouchers]);
  // 親区分で起動中でも、配下の入力区分を選んで登録できる（確認メモ #182／#183）
  const editable = canEnterVoucher(sess);
  const reason = entryBlockReason(sess);
  const ro = !editable;
  /** 参照のみ権限：登録・訂正系のボタンは表示しない（参照の操作だけ残す） */
  const viewOnly = isViewOnly(sess);
  const [dlg, setDlg] = useState<null | '連続' | '按分' | '科目別残' | '現預金残' | 'カレンダー' | '入力の変更' | '訂正' | '削除' | '一括削除' | 'ヘルプ' | '中止'>(null);
  const [awiz, setAwiz] = useState<AllocationWiz>(null);
  const [edit, setEdit] = useState<Voucher | null>(null);
  const [del, setDel] = useState<Voucher[] | null>(null);
  /** 一括削除から開いた削除確認か（行単位の案内にする） */
  const [bulk, setBulk] = useState(false);
  /** 削除の確認をどの画面から開いたか（「削除しないで戻る」でその画面へ戻す。確認メモ #262） */
  const [delFrom, setDelFrom] = useState<'削除' | '一括削除' | null>(null);
  /** 伝票選択の一覧を開き直す番号。削除の確認から戻るときは変えず、絞り込みと選択位置を残す */
  const [pickSeq, setPickSeq] = useState(0);
  /** 一括削除の選択画面へ戻ったとき、選んでいた伝票 */
  const [backIds, setBackIds] = useState<number[] | null>(null);
  const [leave, setLeave] = useState<string | null>(null);
  /** 登録の確認（確認メモ #153）。run＝確認後に実行する登録処理、back＝「入力に戻る」で戻すフォーカス */
  const [ask, setAsk] = useState<null | { run: () => void; back: HTMLElement | null }>(null);
  const askRegister = (run: () => void) => setAsk({ run, back: document.activeElement as HTMLElement | null });
  /** 「登録して印刷」で登録した伝票（確認メモ #187）。登録の前後で伝票の id を比べて取り出す */
  const [printed, setPrinted] = useState<Voucher[] | null>(null);
  const registerAndPrint = () => {
    const r = ask?.run;
    setAsk(null);
    if (!r) return;
    const before = getVouchers().reduce((m, v) => Math.max(m, v.id), 0);
    r();
    const made = getVouchers().filter((v) => v.id > before);
    if (made.length) setPrinted(made);
  };
  const name = displayName(o.format);

  const go = (label: string) => {
    if (!o.onNavigate) return;
    if (o.dirty) setLeave(label);
    else o.onNavigate(label);
  };
  const cycleFund = () => o.onFundMode(FUND_MODES[(FUND_MODES.indexOf(o.fundMode) + 1) % FUND_MODES.length]);
  const candidates = () => { if (!openCandidatesOfFocused()) o.toast('科目・摘要・取引先の入力欄で使えます（入力欄で文字を打つと候補が出ます）'); };

  const G1 = '伝票の操作', G2 = '行の操作', G3 = '入力補助', G4 = '参照';
  // 内部取引の欄は、入力補助の［内部取引］で出す（確認メモ #330）。内部取引科目を使っているとき・側を選んであるときは出したまま
  const [internalOpen, setInternalOpen] = useState(false);
  const sideMode = !!o.onInternalSide;
  const internalShown = !!o.internalLocked || (sideMode ? internalOpen || !!o.internalSide : o.internal);
  const toggleInternalArea = () => {
    if (o.internalLocked) return;
    if (!sideMode) { o.onInternal(); return; }
    if (internalShown) { setInternalOpen(false); o.onInternalSide?.(''); } else setInternalOpen(true);
  };
  const shortcuts: Shortcut[] = [
    { key: 'S', label: '伝票登録', group: G1, run: o.onSubmit, disabled: ro || !!o.blocked },
    { key: 'O', label: '入力の変更（表示項目）', group: G1, run: () => setDlg('入力の変更') },
    ...(o.onNavigate ? ENTRY_FORMATS.map((k, i): Shortcut => ({ key: String(i + 1), label: `形式の切替：${displayName(k)}`, group: G1, run: () => { if (k !== o.format) go(k); } })) : []),
    ...(o.multiRow ? [
      { key: 'N', label: '行追加（最後に追加）', group: G2, run: () => o.onRowAdd?.(), disabled: ro },
      { key: 'I', label: '行挿入（対象行の上に挿入）', group: G2, run: () => o.onRowInsert?.(), disabled: ro },
      { key: 'D', label: '行削除（対象行を削除）', group: G2, run: () => o.onRowDelete?.(), disabled: ro },
    ] : []),
    { key: 'C', label: 'チェック（伝票1枚につき1つ）', group: G1, run: () => o.onFlags({ check: !o.flags.check }), disabled: ro },
    { key: 'F', label: '付箋（赤→青→黄→緑→なし。伝票1枚につき1つ）', group: G1, run: () => o.onFlags({ fusen: nextFusen(o.flags.fusen) }), disabled: ro },
    { key: 'V', label: '証憑（有／無。伝票1枚につき1つ）', group: G1, run: () => o.onFlags({ shohyo: !o.flags.shohyo }), disabled: ro },
    { key: 'J', label: '候補一覧を開く（科目・摘要・取引先・区分の検索）', group: G3, run: candidates, disabled: ro },
    { key: 'K', label: 'カレンダー', group: G3, run: () => setDlg('カレンダー'), disabled: ro },
    { key: 'R', label: '連続定型（定型の伝票をまとめて登録）', group: G3, run: () => setDlg('連続'), disabled: ro },
    { key: 'A', label: '自動按分', group: G3, run: () => setDlg('按分'), disabled: ro },
    ...(o.noInternalButton ? [] : [{ key: 'U', label: '内部取引（入力補助のボタン。内部取引相手区分の欄を出す／しまう）', group: G3, run: () => toggleInternalArea(), disabled: ro || !!o.internalLocked }]),
    { key: 'M', label: '資金モードの切替（自動資金⇄強制資金）', group: G3, run: cycleFund, disabled: ro },
    { key: 'B', label: '科目別残高', group: G4, run: () => setDlg('科目別残') },
    { key: 'Z', label: '現預金残高', group: G4, run: () => setDlg('現預金残') },
    { key: 'H', label: 'キーボード操作一覧', group: 'ヘルプ', run: () => setDlg('ヘルプ') },
  ];
  useShortcuts(shortcuts, 'page');

  /** 伝票の上部の「伝票の形式」の帯は出さない（縦の高さを減らし、スクロールせずに見える量を増やす。確認メモ #350）。
   *  形式の切替は、左のメニューの伝票入力と、キーボードの 1〜4（形式の切替）で行う */
  const topBar: ReactNode = null;
  /** 「入力の変更」「キーボード操作一覧」は、左下の入力補助に置く（確認メモ #156）。参照のみ権限では入力補助が出ないので、参照の並びに置く */
  const settingButtons: ReactNode = (
    <>
      <ActButton label="入力の変更" k="O" accent={o.accent} onClick={() => setDlg('入力の変更')} title="伝票No・証憑・小切手No・予備入力などの表示項目を変更します" />
      <ActButton label="キーボード操作一覧" k="H" accent={o.accent} onClick={() => setDlg('ヘルプ')} title="マウスを使わない操作方法の一覧" />
    </>
  );
  const banner: ReactNode = <ReadOnlyBanner reason={reason} />;

  const why = (t: string) => (ro ? reason : t);
  /** 伝票登録ボタン（各形式の入力欄の中に置く。伝票の操作グループは廃止） */
  const submitButton: ReactNode = viewOnly ? null : <ActButton id={o.submitId} label="登録する" k="S" tone="primary" wide accent={o.accent} disabled={ro || !!o.blocked} title={ro ? reason : o.blocked ? '登録できないエラーがあります。入力欄の下の表示を直すと登録できます' : '入力中の伝票を登録します'} onClick={o.onSubmit} />;
  /** 見出し行の右端に置く「印刷」（日記帳・伝票・振替伝票）。「定型仕訳」ボタンは「連続定型」に統一したため廃止（確認メモ #202） */
  const templateButton: ReactNode = <ScreenPrintMenu page="伝票入力" accent={o.accent} tone="act" />;
  /** 資金モードの切替（自動資金⇄強制資金）。取引区分の右、または伝票の1段目の右端に置く */
  const fundSwitch: ReactNode = viewOnly ? null : (
    <span role="radiogroup" aria-label="資金モード" data-fund-switch title={ro ? reason : FUND_MODE_NOTE[o.fundMode]} style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 2, padding: 2, border: '1px solid #cfd8e0', borderRadius: 8, background: '#eef2f5' }}>
      {FUND_MODES.map((m) => {
        const on = m === o.fundMode;
        return <button key={m} type="button" role="radio" aria-checked={on} tabIndex={-1} className="ef-act" data-menu={'資金モード:' + m} disabled={ro} onClick={() => o.onFundMode(m)} title={ro ? reason : FUND_MODE_NOTE[m]} style={{ padding: '4px 9px', borderRadius: 6, border: 'none', background: on ? (m === '自動資金' ? o.accent : '#6b3fb5') : 'transparent', color: on ? '#fff' : '#48565f', fontSize: 14, fontWeight: on ? 800 : 600, fontFamily: 'inherit', cursor: ro ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}>{m}</button>;
      })}
    </span>
  );
  /** 内部取引スイッチ（相手区分の入力欄の中に置く） */
  const internalSwitch: ReactNode = viewOnly ? null : o.onInternalSide ? <InternalSideSwitch side={o.internalSide ?? ''} onChange={o.onInternalSide} disabled={ro} locked={o.internalLocked} title={ro ? reason : undefined} id={o.internalId} onNext={o.onInternalNext} noNone /> : <InternalSwitch on={o.internal} onToggle={o.onInternal} disabled={ro} locked={o.internalLocked} title={ro ? reason : undefined} id={o.internalId} onNext={o.onInternalNext} />;
  /** 伝票日付の横に置くカレンダーのアイコン（確認メモ #165：入力補助から日付の近くへ移した）。Enter 送りの順序には入れない（K キーでも開ける） */
  const calendarButton: ReactNode = viewOnly ? null : (
    <button type="button" tabIndex={-1} data-calendar-btn disabled={ro} onClick={() => setDlg('カレンダー')} aria-label="カレンダーから日付を選ぶ" title={ro ? reason : 'カレンダーから日付を選びます（K）'}
      style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, padding: 0, border: '1px solid #cfd8e0', borderRadius: 8, background: '#fff', color: ro ? '#a3adb8' : o.accent, cursor: ro ? 'not-allowed' : 'pointer' }}>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><rect x="3" y="4.5" width="18" height="16.5" rx="2.5" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4" /><path d="M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 17h2M11 17h2" /></svg>
    </button>
  );
  const actionGroups: ReactNode = (
    <div data-entry-actions style={{ display: 'grid', gridTemplateColumns: viewOnly ? '1fr' : 'minmax(0, 3fr) minmax(0, 1.25fr) minmax(0, 1.15fr)', gap: 8 }}>
      {!viewOnly && <ActionGroup caption="入力補助">
        <ActButton label="連続定型" k="R" accent={o.accent} disabled={ro} title={why('定型の伝票を一覧で開き、有効にしたものをまとめて登録します（内容の入力と有効／無効の切替もここで行います）')} onClick={() => setDlg('連続')} />
        <ActButton label="自動按分" k="A" accent={o.accent} disabled={ro} title={why('按分テンプレートで、複数の区分・科目に金額を配分します')} onClick={() => setDlg('按分')} />
        {!o.noInternalButton && <ActButton label={internalShown ? '内部取引：あり' : '内部取引'} k="U" menu="内部取引" active={internalShown} accent={o.accent} disabled={ro || !!o.internalLocked} title={o.internalLocked ? '内部取引科目（区分間繰入金など）を使っているため、内部取引の欄を表示しています' : why(internalShown ? '内部取引の欄をしまいます（内部取引なしに戻します）' : '内部取引相手区分の欄を出し、借方か貸方を選べるようにします')} onClick={toggleInternalArea} />}
        {settingButtons}
      </ActionGroup>}
      <ActionGroup caption="参照">
        <ActButton label="科目別残高" k="B" accent={o.accent} onClick={() => setDlg('科目別残')} />
        <ActButton label="現預金残高" k="Z" accent={o.accent} onClick={() => setDlg('現預金残')} />
        {viewOnly && settingButtons}
      </ActionGroup>
      {!viewOnly && <ActionGroup caption="伝票の整理">
        <ActButton label="インポート伝票一括削除" tone="danger" accent={o.accent} disabled={ro} title={why('インポートで取り込んだ伝票を、取込の単位ごとにまとめて削除します')} onClick={() => { setBackIds(null); setDlg('一括削除'); }} />
      </ActionGroup>}
    </div>
  );
  /* 入力補助・参照・伝票の整理は、画面の下のボトムシートにしまう（入力欄を広く見せるため）。
     ふだんは画面の右下に「入力補助・参照」のつまみだけを出し（左下はコピーライトと利用規約）、押すとシートが下からせり上がる。
     ボタンを押す・シートの外を押す・Esc で閉じる（入力欄のないメニューなので Esc・外側で閉じてよい）。
     キーボードの操作（R・A・U・O・H・B・Z）は、シートを開かなくても使える */
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheetAnchor = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  /** シートを出す位置（入力欄の枠の左端・幅・右端から画面の右端までの間。--app-zoom で割って CSS の座標にする） */
  const [sheetBox, setSheetBox] = useState<{ left: number; width: number; right: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = sheetAnchor.current?.parentElement;
      if (!el) return;
      const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-zoom')) || 1;
      const r = el.getBoundingClientRect();
      const right = (window.innerWidth - r.right) / z;
      setSheetBox((b) => (b && Math.abs(b.left - r.left / z) < 1 && Math.abs(b.width - r.width / z) < 1 && Math.abs(b.right - right) < 1 ? b : { left: r.left / z, width: r.width / z, right }));
    };
    measure();
    // 画面の右下に固定するプロトタイプ確認用の表示を、つまみの高さの分だけ上に逃がす
    const root = document.documentElement.style;
    root.setProperty('--entry-sheet-space', '40px');
    const ro = new ResizeObserver(measure);
    if (sheetAnchor.current?.parentElement) ro.observe(sheetAnchor.current.parentElement);
    window.addEventListener('resize', measure);
    return () => { ro.disconnect(); window.removeEventListener('resize', measure); root.removeProperty('--entry-sheet-space'); };
  }, []);
  useEffect(() => {
    if (!sheetOpen) return;
    const onDown = (e: MouseEvent) => { if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) setSheetOpen(false); };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [sheetOpen]);
  const sheetLabel = viewOnly ? '参照' : '入力補助・参照・伝票の整理';
  const chevron = (up: boolean) => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: up ? undefined : 'rotate(180deg)' }}><path d="M6 15l6-6 6 6" /></svg>;
  const actionBar: ReactNode = (
    <div ref={sheetAnchor} data-entry-actions-anchor style={{ height: 0 }}>
      {sheetBox && createPortal(
        sheetOpen ? (
          <div ref={sheetRef} data-entry-sheet role="dialog" aria-label={sheetLabel} onClick={(e) => { if ((e.target as HTMLElement).closest('[data-entry-actions] button')) setSheetOpen(false); }}
            style={{ position: 'fixed', bottom: 0, left: sheetBox.left, width: sheetBox.width, zIndex: 900, background: '#fff', borderRadius: '14px 14px 0 0', boxShadow: '0 -8px 28px rgba(34,48,60,.18)', border: '1px solid #e2e8ee', borderBottom: 'none', padding: '14px 16px 10px', boxSizing: 'border-box', animation: 'entry-sheet-in .18s ease-out' }}>
            {actionGroups}
            {/* 閉じるボタンは、開くボタンと同じ右下に置く */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
              <button type="button" data-entry-sheet-close onClick={() => setSheetOpen(false)} aria-label={`${sheetLabel}を閉じる`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px 8px', border: '1px solid #d3dbe3', borderRadius: 10, background: '#fff', color: '#3d4a57', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
                {chevron(false)}閉じる
              </button>
            </div>
          </div>
        ) : (
          <button type="button" data-entry-sheet-open onClick={() => setSheetOpen(true)} aria-expanded={false}
            style={{ position: 'fixed', bottom: 0, right: sheetBox.right + 16, zIndex: 900, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px 8px', border: '1px solid #d3dbe3', borderBottom: 'none', borderRadius: '10px 10px 0 0', background: '#fff', boxShadow: '0 -3px 12px rgba(34,48,60,.10)', color: '#3d4a57', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>
            {chevron(true)}{sheetLabel}
          </button>
        ),
        document.body,
      )}
    </div>
  );

  // 伝票日付の月を、残高（暦の月）とカレンダー（内部キー：1〜12／99＝決算月／13〜15＝翌年度の予備月）に分けて渡す。
  // year を指定した画面は年と月の組み合わせで判定する（確認メモ #184 の修正）
  const withYear = o.year !== undefined;
  const em = withYear ? parseEntryDate(o.year ?? '', o.month || '8') : parseEntryMonth(o.month || '8');
  const month = !em.ok ? '8' : em.term ? '3' : String(em.month);
  const calMonth = withYear ? (entryMonthKey(o.year ?? '', o.month) || '8') : em.ok ? String(parseInt(o.month.normalize('NFKC'), 10)) : '8';
  /** 連続定型のダイアログに渡す日付（年を持たない画面は内部キーから年と月に直す） */
  const serialDate = withYear ? { year: o.year ?? '', month: o.month } : entryDateOfKey(em.ok ? o.month : '8');
  const printData: TableData | null = printed ? { header: ['伝票No', '日付', '借方科目', '貸方科目', '摘要', '取引先', '金額'], rows: printed.map((v) => [v.no, v.date + (v.term === '決算' ? '（決算月）' : v.term === '予備' ? '（翌年度）' : ''), v.kari, v.kashi, v.tekiyo, v.gyosha ?? '', v.amount]) } : null;
  const mine = entryDivisionsOf(sess);
  const dialogs: ReactNode = (
    <>
      <InputSettingsModal open={dlg === '入力の変更'} onClose={() => setDlg(null)} accent={o.accent} />
      <ShortcutHelpModal open={dlg === 'ヘルプ'} onClose={() => setDlg(null)} shortcuts={shortcuts} formatName={name} enterOrder={o.enterOrder} />
      {/* 連続定型（確認メモ #202）。別ダイアログの中で伝票の入力と有効／無効の切替を行い、有効な伝票をまとめて登録する */}
      {dlg === '連続' && <SerialTemplateModal open onClose={() => setDlg(null)} accent={o.accent} format={o.format} service={o.service} year={serialDate.year} month={serialDate.month} day={o.day} toast={o.toast} onRegistered={o.onRegistered} current={o.lines} />}
      <AllocationWizardModal awiz={awiz} setAwiz={setAwiz} accent={o.accent} onSaved={() => setDlg('按分')} />
      <AllocationRunModal
        open={dlg === '按分'}
        onClose={() => setDlg(null)}
        accent={o.accent}
        onRegister={(vs, date, t, term) => {
          // 実行ごとに固有のID（既存の GUID に相当）。一括削除はこの単位で行う（確認メモ #56）
          const runId = 'alloc-' + Date.now().toString(36);
          // 伝票は自動按分仕訳の形式で作る。1 枚の伝票（ページ）の行は同じ伝票番号にまとめる（確認メモ #295）
          const transfer = isTransferForm(t.form);
          const month = date.split('/')[0];
          let seq = getVouchers().reduce((m, r) => Math.max(m, r.seq), 0);
          const ids: number[] = [];
          for (const v of vs) {
            seq += 1;
            const no = transfer ? date.replace('/', '-') : `${month}-${seq}`;
            const short = v.division.split(' ')[1] ?? v.division;
            for (const r of v.rows) {
              const kariAmount = r.kari ? r.amount : 0;
              const kashiAmount = r.kashi ? r.kashiAmount : 0;
              if (!kariAmount && !kashiAmount) continue;
              ids.push(addVoucher({ kind: FORMAT_KIND[ALLOC_FORMAT[t.form]], date, seq, no, kari: r.kari, kashi: r.kashi, tekiyo: `${r.tekiyo}（${short}）`, amount: kariAmount || kashiAmount, gyosha: r.gyosha, ...(transfer ? { kariAmount, kashiAmount } : {}), service: v.division, shohyo: true, source: '自動按分', from: '自動按分', batch: runId, ...(term ? { term } : {}) }).id);
            }
          }
          o.onRegistered?.(ids);
          o.toast(`自動按分：${vs.length} 枚の伝票を登録しました（${t.form}）`);
        }}
        onNew={() => { setDlg(null); setAwiz({ step: 0, t: blankAllocation({ kari: o.kari, kashi: o.kashi, tekiyo: o.lines[0]?.tekiyo ?? '' }) }); }}
      />
      {dlg === '科目別残' && <AccountBalanceModal open onClose={() => setDlg(null)} accent={o.accent} entries={current} month={month} focus={[o.kari, o.kashi]} />}
      {dlg === '現預金残' && <CashBalanceModal open onClose={() => setDlg(null)} accent={o.accent} entries={current} month={month} focus={[o.kari, o.kashi]} />}
      {dlg === 'カレンダー' && <CalendarModal open extended onClose={() => setDlg(null)} accent={o.accent} entries={vouchers} month={calMonth} day={o.day} onPick={(m, d) => { if (withYear) { const k = entryDateOfKey(m); o.onPickDate(k.month, d, k.year); o.toast(`日付を ${entryDateText(k.month, d, k.year)} にしました`); } else { o.onPickDate(m, d); o.toast(`日付を ${entryDateText(m, d)} にしました`); } }} />}
      <VoucherPickerModal key={(dlg === '訂正' ? 'e' : 'd') + pickSeq} open={dlg === '訂正' || dlg === '削除'} mode={dlg === '削除' ? '削除' : '訂正'} onClose={() => { setDlg(null); setPickSeq((n) => n + 1); }} accent={o.accent} onPick={(g) => { if (dlg === '削除') { setBulk(false); setDel(g.rows); setDelFrom('削除'); } else { setEdit(g.head); setPickSeq((n) => n + 1); } setDlg(null); }} />
      <EditVoucherModal entry voucher={edit} onClose={() => setEdit(null)} accent={o.accent} returnTo={name} />
      <DeleteVoucherModal entry multi={bulk} rows={del} onClose={() => { setDel(null); setDelFrom(null); setPickSeq((n) => n + 1); }} onCancel={delFrom ? () => { setBackIds(delFrom === '一括削除' ? (del ?? []).map((r) => r.id) : null); setDel(null); setDlg(delFrom); setDelFrom(null); } : undefined} onDeleted={() => { o.onDeleted?.((del ?? []).map((r) => r.id)); o.toast(bulk ? `インポート伝票 ${(del ?? []).length} 行を削除しました` : '伝票を削除しました'); }} />
      {/* インポート伝票の一括削除（確認メモ #159）。対象は、いま登録できる入力区分の伝票 */}
      {dlg === '一括削除' && <BulkDeleteModal src="インポート" initial={backIds ?? undefined} all={vouchers.filter((v) => mine.includes(v.service))} onClose={() => setDlg(null)} onConfirm={(ids) => { setDlg(null); setBulk(true); setDelFrom('一括削除'); setDel(vouchers.filter((v) => ids.includes(v.id))); }} />}
      {/* 登録の確認（確認メモ #153）。Enter でそのまま登録できるよう、初期フォーカスは「登録する」 */}
      <ConfirmModal open={!!ask} title="伝票登録の確認" okLabel="登録する" focusOk accent={o.accent} extra={<button type="button" className="ef-act" data-register-print onClick={registerAndPrint} title="登録したあと、その伝票の印刷プレビューを開きます" style={btn(o.accent)}>登録して印刷</button>} onClose={() => { const b = ask?.back; setAsk(null); window.setTimeout(() => b?.focus(), 0); }} onOk={() => { const r = ask?.run; setAsk(null); r?.(); }}>
        この内容で伝票を登録しますか？
        <div data-register-confirm style={{ marginTop: 8, padding: '8px 12px', borderRadius: 8, background: '#f3f6f9', fontSize: 14, lineHeight: 1.8 }}>入力区分：<b>{o.service || '（未指定）'}</b><br />伝票日付：<b>{entryDateText(o.month, o.day, o.year)}</b></div>
      </ConfirmModal>
      {/* 登録した伝票の印刷（確認メモ #187） */}
      {/* 登録して印刷：ほかの帳票と同じ「出力先（基本条件つき）と詳細設定のタブ」（確認事項「印刷の画面遷移の統一」） */}
      {printed && printData && <PrintOutDialog open onClose={() => setPrinted(null)} name={/振替/.test(o.format) ? '振替伝票' : '仕訳伝票'} accent={o.accent} data={() => printData} meta={`登録した伝票 ${printed.length} 件`} />}
      <ConfirmModal open={dlg === '中止'} title="伝票中止の確認" okLabel="入力中の伝票を破棄する" danger accent={o.accent} onClose={() => setDlg(null)} onOk={() => { setDlg(null); o.onCancel(); o.toast('入力中の伝票を破棄しました'); }}>
        入力中の伝票を破棄します。<b>登録済みの伝票には影響しません。</b>
      </ConfirmModal>
      <ConfirmModal open={leave != null} title="入力中の伝票があります" okLabel={`破棄して${leave && (ENTRY_FORMATS as readonly string[]).includes(leave) ? '形式を切り替える' : '移動する'}`} danger accent={o.accent} onClose={() => setLeave(null)} onOk={() => { const to = leave; setLeave(null); if (to) o.onNavigate?.(to); }}>
        「{leave ? displayName(leave) : ''}」へ移動すると、<b>入力中（未登録）の伝票は破棄されます。</b><br />登録してから移動する場合は「入力に戻る」を押し、伝票登録を行ってください。
      </ConfirmModal>
    </>
  );

  return { internalShown, topBar, banner, actionBar, calendarButton, submitButton, templateButton, fundSwitch, internalSwitch, dialogs, editable, reason, viewOnly, askRegister, openEdit: (v: Voucher) => setEdit(v), openDelete: (rows: Voucher[]) => { setBulk(false); setDel(rows); } };
}
