// 各種設定メニュー（ヘッダーの歯車 → パネル）。旧「保守」メニューを性質ごとに分類（依頼書 5.1.2）。
//   マスター設定／登録機能／保守・運用／年度更新 を見出しで分け、
//   取り消しできない「年度更新」は警告色で囲んで離して配置する（5.5.2／6.4）。参照年度の切替はヘッダーの「会計期間」で行う。
//   重複していた 財産目録設定・計算書類に対する注記 は「帳票・印刷 › 別紙」に一本化（5.5.3）。

/** サポートサイトのURL（仮。正式なURLはクライアントに確認） */
export const SUPPORT_URL = 'https://www.child.co.jp/';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { REGISTER_SCREENS, SETTINGS_GROUPS, SETTINGS_MENU, settingsMenuName, type SettingsGroup } from '../data';
import { startKindOf, useSession } from '../store/session';
import { canOpen } from '../store/access';
import { HomeOptionsModal } from './HomeOptionsModal';
import { MenuDisplayModal } from './MenuDisplayModal';

interface Props {
  accent: string;
  active: string;
  onNavigate: (label: string) => void;
}

const DANGER = '#c0392b';
/** 入力区分でのみ使える設定（親区分・合算区分では無効表示） */
const ENTRY_ONLY = [...REGISTER_SCREENS, '摘要辞書', '取引先'];

export function SettingsMenu({ accent, active, onNavigate }: Props) {
  const [open, setOpen] = useState(false);
  // ホーム画面表示オプション（確認メモ #152）：ホームの右上から、各種設定へ移した。画面ではなくモーダルで開く
  const [homeOpt, setHomeOpt] = useState(false);
  const [menuDisp, setMenuDisp] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const session = useSession();
  const kind = startKindOf(session);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  const isActive = SETTINGS_MENU.includes(active);

  const item = (label: string, g: SettingsGroup) => {
    const on = active === label;
    const off = ENTRY_ONLY.includes(label) && kind !== '入力区分';
    const color = off ? '#b3bcc5' : g.danger ? DANGER : on ? accent : '#22303c';
    const style: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left', padding: '7px 10px', border: 'none', background: on ? '#eef2f6' : 'transparent', borderRadius: 7, fontSize: 14, fontFamily: 'inherit', color, fontWeight: on || g.danger ? 700 : 500, cursor: off ? 'not-allowed' : 'pointer' };
    return (
      <button key={label} type="button" className="menu-sub" data-menu={label} aria-disabled={off} title={off ? `${kind}で起動中は利用できません（入力区分ごとの設定です）` : undefined} onClick={off ? undefined : () => { setOpen(false); onNavigate(label); }} style={style}>
        <span style={{ flex: 1 }}>{settingsMenuName(label)}</span>
        {off && <span style={{ fontSize: 12, fontWeight: 700, padding: '1px 6px', borderRadius: 8, background: '#f1f4f6', color: '#9aa5b1' }}>利用不可</span>}
      </button>
    );
  };
  const homeOptItem = (
    <button key="ホーム画面表示オプション" type="button" className="menu-sub" data-menu="ホーム画面表示オプション" onClick={() => { setOpen(false); setHomeOpt(true); }} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left', padding: '7px 10px', border: 'none', background: 'transparent', borderRadius: 7, fontSize: 14, fontFamily: 'inherit', color: '#22303c', fontWeight: 500, cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>ホーム画面表示オプション</span>
    </button>
  );
  // 左のメニュー（サイドバー）の出し方：アイコンだけ／表示しない（確認メモ #387）
  const menuDispItem = (
    <button key="メニューボタン表示設定" type="button" className="menu-sub" data-menu="メニューボタン表示設定" onClick={() => { setOpen(false); setMenuDisp(true); }} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', textAlign: 'left', padding: '7px 10px', border: 'none', background: 'transparent', borderRadius: 7, fontSize: 14, fontFamily: 'inherit', color: '#22303c', fontWeight: 500, cursor: 'pointer' }}>
      <span style={{ flex: 1 }}>メニューボタン表示設定</span>
    </button>
  );
  const group = (g: SettingsGroup, extra?: ReactNode) => (
    <section key={g.key} style={{ breakInside: 'avoid', border: '1px solid ' + (g.danger ? '#f2c9c2' : '#dde4ea'), borderRadius: 10, overflow: 'hidden', background: g.danger ? '#fdf5f3' : '#fff' }}>
      <div style={{ padding: '7px 12px', background: g.danger ? '#f9e4df' : '#eef2f6', borderBottom: '1px solid ' + (g.danger ? '#f2c9c2' : '#dde4ea') }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: g.danger ? DANGER : '#22303c', letterSpacing: '.04em', display: 'flex', alignItems: 'center', gap: 6 }}>
          {g.danger && <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={DANGER} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l10 18H2z" /><path d="M12 10v5M12 18v.5" /></svg>}
          {g.label}
        </div>
        {g.note && <div style={{ fontSize: 12, color: g.danger ? '#b5564a' : '#7a8794', marginTop: 1 }}>{g.note}</div>}
      </div>
      <div style={{ padding: 6 }}>{g.items.filter((l) => canOpen(l, session.access)).map((l) => item(l, g))}{extra}</div>
    </section>
  );
  const by = (k: string) => SETTINGS_GROUPS.find((g) => g.key === k)!;

  // 会計本体を使えないアカウントには出さない（各種設定は会計本体の機能）。減価償却だけを使うアカウントには、減価償却の環境設定だけを出す（確認メモ #551）
  const core = session.access.core;
  if (!core && !session.access.dep) return null;

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        data-menu="設定メニュー"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title="各種設定"
        aria-label="各種設定"
        style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: 32, height: 32, padding: 0, borderRadius: 16, background: open || isActive ? accent : '#f4f6f8', color: open || isActive ? '#fff' : '#5b6773', border: '1px solid ' + (open || isActive ? accent : '#e2e8ee'), cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
        </svg>
      </button>
      {open && (
        <div role="menu" style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: core ? 860 : 300, maxWidth: 'calc(100vw - 24px)', maxHeight: 'calc(100vh - 90px)', overflow: 'auto', background: '#fff', border: '1px solid #dde4ea', borderRadius: 12, boxShadow: '0 12px 32px rgba(24,42,62,.18)', padding: 10, zIndex: 130, fontFamily: "'Noto Sans JP', sans-serif" }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '4px 10px 8px' }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>各種設定</span>
            <span style={{ fontSize: 12, color: '#9aa5b1' }}>起動中の区分：{session.division}（{kind}）</span>
          </div>
          {/* 3列：左＝マスター設定＋登録機能、中＝各種設定、右＝保守・運用＋年度更新（警告色。右下に離して置く） */}
          {!core ? group(by('maint')) : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12, alignItems: 'start' }}>
            <div style={{ display: 'grid', gap: 12 }}>
              {group(by('master'))}
              {group(by('register'))}
            </div>
            {group(by('config'), <>{homeOptItem}{menuDispItem}</>)}
            <div style={{ display: 'grid', gap: 12 }}>
              {group(by('maint'))}
              {group(by('update'))}
            </div>
          </div>}
        </div>
      )}
      <HomeOptionsModal open={homeOpt} onClose={() => setHomeOpt(false)} accent={accent} />
      <MenuDisplayModal open={menuDisp} onClose={() => setMenuDisp(false)} accent={accent} />
    </div>
  );
}
