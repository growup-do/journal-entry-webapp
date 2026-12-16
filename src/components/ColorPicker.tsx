// 色の選択（確認メモ #597）
//   Excel のセルの塗りつぶしのように、用意した色の一覧（テーマの色と濃淡・標準の色）から 1 回のクリックで選ぶ。
//   一覧にない色は「その他の色」から、これまでと同じように自由に指定できる。
//   ボタンを押すと色の一覧を開く。入力内容を持たない一覧なので、Esc と外側のクリックで閉じる。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { createPortal } from 'react-dom';

const THEME = ['#ffffff', '#000000', '#e7e6e6', '#44546a', '#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'];
const STANDARD = ['#c00000', '#ff0000', '#ffc000', '#ffff00', '#92d050', '#00b050', '#00b0f0', '#0070c0', '#002060', '#7030a0'];

const hex2 = (n: number) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0');
/** to（白か黒）へ rate の割合だけ寄せた色 */
const mix = (hex: string, to: number, rate: number) => {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c + (to - c) * rate);
  return '#' + ch.map(hex2).join('');
};
/** テーマの色の濃淡（Excel と同じ並び：明るい色は暗く、黒は明るく、ほかは明るい 3 段と暗い 2 段） */
const shadesOf = (c: string) => {
  if (c === '#ffffff' || c === '#e7e6e6') return [0.05, 0.15, 0.25, 0.35, 0.5].map((r) => mix(c, 0, r));
  if (c === '#000000') return [0.5, 0.35, 0.25, 0.15, 0.05].map((r) => mix(c, 255, r));
  return [...[0.8, 0.6, 0.4].map((r) => mix(c, 255, r)), ...[0.25, 0.5].map((r) => mix(c, 0, r))];
};
const SHADES = THEME.map(shadesOf);

const norm = (v?: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');

export function ColorPicker({ value, onChange, label, fallback = '#ffffff', disabled, showCode, size = 'md' }: { value?: string; onChange: (c: string) => void; /** 読み上げ・ツールチップ用の名前（例「背景色」） */ label: string; /** 値が空のときに見せる色 */ fallback?: string; disabled?: boolean; /** 色コードをボタンに出す */ showCode?: boolean; size?: 'sm' | 'md' }) {
  const cur = norm(value) || fallback;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLInputElement>(null);

  // 一覧は body に出す（モーダルや表のスクロール枠で切れないように）。ボタンの真下、画面からはみ出すときは上に出す
  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-zoom')) || 1;
    const r = btnRef.current.getBoundingClientRect();
    const w = 252, h = 236;
    const vw = window.innerWidth / z, vh = window.innerHeight / z;
    let x = r.left / z, y = r.bottom / z + 4;
    if (x + w > vw - 8) x = Math.max(8, vw - w - 8);
    if (y + h > vh - 8) y = Math.max(8, r.top / z - h - 4);
    setPos({ x, y });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!panelRef.current?.contains(t) && !btnRef.current?.contains(t)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); } };
    const off = () => setOpen(false);
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', off);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', off); };
  }, [open]);

  const pick = (c: string) => { onChange(c); setOpen(false); };
  const cell = (c: string, key: string, big = false): JSX.Element => {
    const on = c === cur;
    return <button key={key} type="button" data-color-cell={c} onClick={() => pick(c)} title={c} aria-label={c} aria-pressed={on} style={{ width: 20, height: big ? 20 : 16, padding: 0, border: on ? '2px solid #22303c' : '1px solid ' + (c === '#ffffff' ? '#cfd8e0' : 'rgba(0,0,0,.08)'), outline: on ? '1px solid #fff' : 'none', outlineOffset: -3, background: c, cursor: 'pointer', borderRadius: 2 }} />;
  };
  const head: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#5b6773', margin: '2px 0 5px' };
  const h = size === 'sm' ? 26 : 32;

  return (
    <>
      <button ref={btnRef} type="button" data-color-picker={label} disabled={disabled} aria-label={`${label}を選ぶ`} aria-expanded={open} title={label} onClick={() => setOpen((o) => !o)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: h, padding: '0 6px 0 4px', border: '1px solid #cfd8e0', borderRadius: 6, background: '#fff', cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.5 : 1, fontFamily: 'inherit', flex: 'none' }}>
        <span aria-hidden style={{ width: size === 'sm' ? 24 : 28, height: h - 10, borderRadius: 3, background: cur, border: '1px solid rgba(0,0,0,.15)' }} />
        {showCode && <span style={{ fontSize: 12, color: '#48565f', fontVariantNumeric: 'tabular-nums' }}>{cur}</span>}
        <svg aria-hidden width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="#7a8794" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && pos && createPortal(
        <div ref={panelRef} role="dialog" aria-label={`${label}の色`} data-color-panel style={{ position: 'fixed', left: pos.x, top: pos.y, width: 252, zIndex: 5000, background: '#fff', border: '1px solid #dde4ea', borderRadius: 10, boxShadow: '0 12px 32px rgba(24,40,56,.18)', padding: '10px 12px 8px', fontFamily: "'Noto Sans JP', sans-serif" }}>
          <div style={head}>テーマの色</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 20px)', gap: '0 3px', justifyContent: 'space-between' }}>{THEME.map((c) => cell(c, 't' + c, true))}</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 20px)', gap: '1px 3px', justifyContent: 'space-between', marginTop: 4 }}>
            {[0, 1, 2, 3, 4].flatMap((row) => SHADES.map((s, i) => cell(s[row], `s${row}-${i}`)))}
          </div>
          <div style={{ ...head, marginTop: 9 }}>標準の色</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(10, 20px)', gap: '0 3px', justifyContent: 'space-between' }}>{STANDARD.map((c) => cell(c, 'p' + c, true))}</div>
          <div style={{ borderTop: '1px solid #eef2f5', marginTop: 9, paddingTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
            <button type="button" data-color-more onClick={() => moreRef.current?.click()} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '5px 6px', border: 'none', borderRadius: 6, background: 'transparent', fontSize: 13, fontWeight: 600, color: '#22303c', fontFamily: 'inherit', cursor: 'pointer' }}>
              <span aria-hidden style={{ width: 16, height: 16, borderRadius: 3, background: 'conic-gradient(#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)' }} />
              その他の色…
            </button>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: '#7a8794', fontVariantNumeric: 'tabular-nums' }}>{cur}</span>
            <input ref={moreRef} type="color" value={cur} onChange={(e) => onChange(e.target.value.toLowerCase())} aria-label={`${label}を自由に選ぶ`} tabIndex={-1} style={{ position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none', bottom: 8, right: 12 }} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
