// 仕訳伝票入力 画面 — Webアプリ プロトタイプ
// 2つのUI案（フォーム型 / スプレッドシート型）をフルスクリーンで切り替えて確認できる。
// メニューから画面（単一入力 / 伝票入力）を切り替え。各画面は独立した状態を持つ。
// 元帳１／元帳２／残高照合は通常の画面として開く（入口は伝票入力の参照パネル・ホーム）。
// 右下の「確認メモ」でクライアントとの確認事項を画面上に貼れる（Firestore で共有）。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { setProtoDockHidden, useProtoDockHidden } from './store/protoDock';
import { FormScreen } from './components/FormScreen';
import { MemoLayer } from './memo/MemoLayer';
import { getSession, setSession, useSession } from './store/session';
import { SettlementAuditModal } from './components/SettlementAuditModal';
import { JournalCountModal } from './components/JournalCountModal';
import { DailyAuditModal } from './components/DailyAuditPage';
import { CorporatePrintModal } from './components/CorporatePrintModal';
import { DepEnvModal } from './components/DepEnvSettings';
import { DEFAULT_MENU, displayName } from './data';
import { LoginPage } from './components/LoginPage';
import { isReviewMode, setReviewMode, REVIEW_ACCOUNT_DISABLED } from './store/review';
import { FeatureListPage } from './components/FeatureListPage';
import { LegalPage } from './components/LegalPage';
import { FlowMapPage } from './components/FlowMapPage';
import { IssueBoardPage } from './components/IssueBoardPage';
import { clearUnsaved, unsavedLabel } from './store/unsaved';
import { ConfirmHost } from './components/ConfirmDialog';
import { ACCESS_DENIED, FULL_ACCESS, canOpen, firstAllowed } from './store/access';
import { Modal } from './components/Modal';
import { IconButton, btn } from './components/ui';

type Mode = 'form' | 'sheet';
/** ページ遷移ではなくモーダルで開くメニュー */
const MODAL_MENU = ['決算調査', '法人調査', '仕訳数', '日次調査', '法人印刷', '減価償却の環境設定'];
/** 廃止・統合した画面キーの読み替え（保存済みの画面・お気に入り・確認メモから開いたとき用） */
/** 旧メニュー名（現行の保守メニュー・廃止した画面）→ Web版の画面。?open= や保存済みの画面名で来たときに読み替える */
const RETIRED: Record<string, string> = {
  一括印刷: '印刷センター', 年度の切替: 'ホーム', '年度更新・切替': '年度更新', ログアウト: 'ホーム', パスワード: 'ユーザー設定', 'メンバーの追加、管理': 'ユーザー設定',
  部門: 'ホーム', タグ: 'ホーム', 他社ソフトデータの移行: 'ホーム', 電子印: 'ホーム',
  // 画面ではないメニュー名（参照パネルの表示・ヘッダーの検索）。確認メモから開いたときは、それがある画面を開く
  当年仕訳: '伝票入力', 前年仕訳: '伝票入力', 機能から探す: 'ホーム',
  // 依頼書 5.5.3：保守メニューの重複項目は「帳票・印刷 › 別紙」に一本化
  財産目録設定: '別紙（注記・明細書・財産目録）', '計算書類に対する注記（法人全体用）': '別紙（注記・明細書・財産目録）', '計算書類に対する注記（拠点区分用）': '別紙（注記・明細書・財産目録）',
  データのピックアップ: 'データのバックアップ', 動作印刷設定の読込: '環境設定', 動作環境: '環境設定', 仕訳辞書: '連続定型仕訳', 連続定型仕訳登録: '連続定型仕訳', 自動按分仕訳登録: '自動按分仕訳', 摘要マスター: '摘要辞書', 使用科目設定: '勘定科目', 補助簿設定: '勘定科目',
  伝票チェック: '整合性チェック', 科目チェック: '整合性チェック', 業者: '取引先', 業者予算: '予算', 資金収支予算: '予算',
};
const alive = (p: string) => RETIRED[p] ?? p;

/** 機能一覧（サイトマップ）からの「画面を開く」：?open=画面名（mode・year は互換のため無視）
 *  読み込み時に1回だけ解釈し、URLは元に戻す（再描画で消えないようモジュール初期化時に処理） */
const BOOT = (() => {
  const p = new URLSearchParams(window.location.search);
  const open = p.get('open');
  if (!open) return null;
  try { window.history.replaceState(null, '', window.location.pathname); } catch { /* ignore */ }
  return { open };
})();

const readSaved = (k: string) => { try { return sessionStorage.getItem(k) ?? ''; } catch { return ''; } };
const save = (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } };

/** 静的ページ（機能一覧）のメモ画面キー。アプリ内から遷移するときは ?page=features を開く */
const FEATURES_KEY = 'static:features';
const labelOf = (key: string) => {
  if (key === 'login') return 'ログイン画面';
  if (key === FEATURES_KEY) return '機能一覧（サイトマップ）';
  const p = key.split(':')[1];
  return p ?? key;
};

/** 入力の変更「表示フォント」：小さ目のときは画面全体を 80% に縮小する（大き目が標準の大きさ）。ログイン画面は常に標準 */
function useFontScale(loggedIn: boolean) {
  const font = useSession().input.font;
  useEffect(() => {
    const small = loggedIn && font === '小さ目';
    // 縮小しても画面の高さ（100vh）は縮まないので、各ページの最小高さは 100vh ÷ 倍率 で計算する（フッターをブラウザの下端に保つ）
    document.documentElement.style.setProperty('zoom', small ? '0.8' : '');
    document.documentElement.style.setProperty('--app-zoom', small ? '0.8' : '1');
    return () => { document.documentElement.style.removeProperty('zoom'); document.documentElement.style.removeProperty('--app-zoom'); };
  }, [loggedIn, font]);
}

export default function App() {
  // 静的ページ（フッターから同じタブで開く）：機能一覧／利用規約／個人情報保護方針
  const params = new URLSearchParams(window.location.search);
  const staticPage = params.get('page');
  // 確認用アカウントでログインしたブラウザ：確認メモ・確認事項・やりとりなどプロトタイプ確認用の表示を出さない
  const review = isReviewMode();
  const boot = BOOT;
  const bootPage = boot && boot.open !== 'ログイン' && !MODAL_MENU.includes(boot.open) ? boot.open : null;
  // ログイン状態（プロトタイプ：タブを閉じるまで保持）。すべての画面・確認用ページはログイン必須
  const [loggedIn, setLoggedIn] = useState<boolean>(() => {
    if (boot?.open === 'ログイン') {
      try { sessionStorage.removeItem('proto-logged-in'); } catch { /* ignore */ }
      return false;
    }
    // 確認用アカウントを止めているときは、そのアカウントでログイン中のタブもログアウトする
    if (REVIEW_ACCOUNT_DISABLED && review) {
      try { sessionStorage.removeItem('proto-logged-in'); } catch { /* ignore */ }
      return false;
    }
    // ?open=／?page= で直接開いた場合も、ログイン済み（このタブ）でなければログイン画面を先に出す（ログイン必須）
    try {
      return sessionStorage.getItem('proto-logged-in') === '1';
    } catch {
      return false;
    }
  });
  useFontScale(loggedIn);
  // このアカウントで使える機能（確認事項「小口、預金、減価について」）。許可のない画面は開かず、許可された最初の画面を出す
  const access = useSession().access;
  const login = (kind: 'standard' | 'review' = 'standard', id = 'me') => {
    // 確認用アカウントならプロトタイプ確認用の表示を出さないモードに（ほかのアカウントで解除）
    setReviewMode(kind === 'review');
    // ログインしたアカウントと、そのアカウントの使える機能（ユーザー設定で管理者が決めたもの）
    setSession((cur) => ({ accountId: id, access: cur.memberAccess[id] ?? FULL_ACCESS }));
    try { sessionStorage.setItem('proto-logged-in', '1'); } catch { /* ignore */ }
    setLoggedIn(true);
    // ?open=／?page= で直接開いたときは、ログイン後にその画面へ（区分・年度の選択は挟まない）
    if (bootPage || boot || staticPage) return;
    // 通常の起動時は区分・年度の選択を先に表示し、その後は設定された初期画面（ホーム／伝票入力）へ
    try { sessionStorage.setItem('proto-pick-division', '1'); } catch { /* ignore */ }
    { const ss = getSession(); setPage(ss.startScreen === '伝票入力' ? ss.startEntry ?? '伝票入力' : ss.startScreen ?? DEFAULT_MENU); }
  };
  const logout = () => {
    try { sessionStorage.removeItem('proto-logged-in'); } catch { /* ignore */ }
    setLoggedIn(false);
  };
  // 保存されていない変更があるまま、ほかの画面へ移ろうとしたときの確認（確認メモ #224・#225）
  const [leave, setLeave] = useState<null | { label: string; go: () => void }>(null);
  const guard = (go: () => void) => { const label = unsavedLabel(); if (label) setLeave({ label, go }); else go(); };
  // 使える機能にない画面を開こうとしたときの案内
  const [denied, setDenied] = useState<string | null>(null);
  // 表示中のUI案・画面は sessionStorage に保持（静的ページから戻ったときに元の画面へ復帰）
  // 画面構成はフォーム型のみ（スプレッドシート型の案は廃止。メモの画面キーは互換のため 'form:' を維持）
  const mode: Mode = 'form';
  const [page, setPageRaw] = useState<string>(() => { const saved = readSaved('proto-page'); return alive(bootPage ?? (saved && !MODAL_MENU.includes(saved) ? saved : DEFAULT_MENU)); });
  const setPage = (raw: string) => { const p = alive(raw); setPageRaw(p); save('proto-page', p); };
  // URL で直接開いたときも、このアカウントで使える機能だけを開く
  const bootModal = (...names: string[]) => !!boot && names.includes(boot.open) && canOpen(boot.open, access);
  const [auditOpen, setAuditOpen] = useState(bootModal('決算調査', '法人調査'));
  const [countOpen, setCountOpen] = useState(bootModal('仕訳数'));
  const [dailyOpen, setDailyOpen] = useState(bootModal('日次調査'));
  const [corpPrintOpen, setCorpPrintOpen] = useState(bootModal('法人印刷'));
  /** 減価償却の環境設定：各種設定から、どの画面の上にも開ける（確認メモ #551） */
  const [depEnvOpen, setDepEnvOpen] = useState(bootModal('減価償却の環境設定'));
  // モーダル（決算調査／仕訳数／日次調査／法人印刷）を開いている間は、確認メモをそのモーダルの画面として扱う
  // 表示する画面：使える機能にない画面が残っていたら（保存済みの画面・初期画面など）、許可された最初の画面に読み替える
  const shown = canOpen(page, access) ? page : firstAllowed(access);
  // 画面を移ったら、前の画面のスクロール位置を引き継がずに一番上から表示する（確認メモ #593）
  useLayoutEffect(() => { window.scrollTo(0, 0); document.querySelectorAll<HTMLElement>('[data-page-bg] main').forEach((m) => { m.scrollTop = 0; }); }, [shown]);
  const screenKey = auditOpen ? `${mode}:決算調査` : countOpen ? `${mode}:仕訳数` : dailyOpen ? `${mode}:日次調査` : corpPrintOpen ? `${mode}:法人印刷` : depEnvOpen ? `${mode}:減価償却の環境設定` : `${mode}:${shown}`;

  // メニュー選択：決算調査はページ遷移ではなくモーダルで開く（既存システムと同じ）
  const selectMenu = (label: string) => {
    // ログアウトは確認画面を挟まず、そのままログイン画面へ
    if (label === 'ログアウト') { guard(logout); return; }
    // このアカウントで使えない機能は開かない（メニューには出していないが、画面内のリンクなどから来たとき用）
    if (!canOpen(alive(label), access)) { setDenied(alive(label)); return; }
    // 法人調査は決算調査と同じ内容（右上ボタンの要否は確認メモで確認中）
    // 調査・印刷のモーダルは今の画面の上に開くだけなので、未保存の確認はしない
    if (label === '決算調査' || label === '法人調査') setAuditOpen(true);
    else if (label === '仕訳数') setCountOpen(true);
    else if (label === '日次調査') setDailyOpen(true);
    else if (label === '法人印刷') setCorpPrintOpen(true);
    else if (label === '減価償却の環境設定') setDepEnvOpen(true);
    else if (alive(label) !== shown) guard(() => setPage(label));
  };

  // 画面の中の部品からの画面移動（goScreen）。メニュー選択と同じ扱い（未保存の確認・権限の確認を通す）
  useEffect(() => {
    const h = (e: Event) => { const key = (e as CustomEvent<string>).detail; if (key) selectMenu(key); };
    window.addEventListener('proto-navigate', h);
    return () => window.removeEventListener('proto-navigate', h);
  });

  const screenLabel = labelOf;
  const navigateTo = (key: string) => {
    if (key === FEATURES_KEY) { window.location.href = '?page=features'; return; }
    const p = key.split(':')[1];
    if (!p) return;
    // 確認メモから移るときは、開いているモーダルを閉じてから目的の画面を開く
    // （決算調査を開いたまま日次調査のメモを選ぶと、画面キーが決算調査のままでメモが開けなかった。確認メモ #126）
    if (!canOpen(alive(p), access)) { setDenied(alive(p)); return; }
    const go = () => {
      setAuditOpen(p === '決算調査' || p === '法人調査');
      setCountOpen(p === '仕訳数');
      setDailyOpen(p === '日次調査');
      setCorpPrintOpen(p === '法人印刷');
      setDepEnvOpen(p === '減価償却の環境設定');
      if (!MODAL_MENU.includes(p)) setPage(p);
    };
    if (MODAL_MENU.includes(p) || alive(p) === shown) go(); else guard(go);
  };

  if (!loggedIn) {
    return (
      <>
        {/* ログイン画面には確認メモを置かない（確認用アカウントの人がログイン前に見てしまうため） */}
        <LoginPage onLogin={login} />
      </>
    );
  }
  // 確認用のページ（機能一覧／利用規約／画面遷移図／確認事項・やりとり）もログイン後にだけ表示する
  if (staticPage === 'features') {
    return (
      <>
        <FeatureListPage />
        {!review && <MemoLayer screenKey={FEATURES_KEY} screenLabel={labelOf} onNavigate={(key) => { if (key === FEATURES_KEY) return; const [m, pg] = key.split(':'); window.location.href = key === 'login' ? '?open=ログイン' : `?open=${encodeURIComponent(pg ?? '')}&mode=${m}`; }} />}
      </>
    );
  }
  if (staticPage === 'terms') return <LegalPage />;
  if (staticPage === 'flow') return <FlowMapPage />;
  if (staticPage === 'issues' && !review) return <IssueBoardPage />;

  return (
    <>
      <FormScreen page={shown} onNavigate={selectMenu} onLogout={() => guard(logout)} />
      <RoleSwitchBar review={review} guard={guard} />
      <ConfirmHost />
      <DepEnvModal open={depEnvOpen} onClose={() => setDepEnvOpen(false)} accent="#1f7a52" />
      <CorporatePrintModal open={corpPrintOpen} onClose={() => setCorpPrintOpen(false)} />

      <SettlementAuditModal open={auditOpen} onClose={() => setAuditOpen(false)} onNavigate={(p) => { if (alive(p) === shown) setAuditOpen(false); else guard(() => { setAuditOpen(false); setPage(p); }); }} />
      <JournalCountModal open={countOpen} onClose={() => setCountOpen(false)} />
      <DailyAuditModal open={dailyOpen} onClose={() => setDailyOpen(false)} onNavigate={(p) => { setDailyOpen(false); selectMenu(p); }} accent="#1f7a52" />

      {!review && <MemoLayer screenKey={screenKey} screenLabel={screenLabel} onNavigate={navigateTo} docked />}

      {/* 保存されていない変更があるときの確認（確認メモ #224・#225）。Esc・外側のクリックでは閉じない */}
      <Modal open={!!leave} onClose={() => setLeave(null)} title="保存されていない変更があります" width={520}>
        <div data-unsaved-confirm style={{ padding: '18px 22px 20px' }}>
          <div style={{ fontSize: 15, lineHeight: 1.9, color: '#28323c' }}>
            <b>{leave?.label}</b> の変更が保存されていません。<br />
            このまま移動すると、変更した内容は失われます。保存せずに移動しますか？
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
            <button type="button" style={btn('#1f7a52', true)} onClick={() => setLeave(null)}>この画面に戻る</button>
            <button type="button" style={btn('#b23b3b')} onClick={() => { const go = leave?.go; setLeave(null); clearUnsaved(); go?.(); }}>保存せずに移動する</button>
          </div>
        </div>
      </Modal>

      {/* 使える機能にない画面を開こうとしたときの案内 */}
      <Modal open={!!denied} onClose={() => setDenied(null)} title="この機能は利用できません" width={480}>
        <div data-access-denied style={{ padding: '18px 22px 20px' }}>
          <div style={{ fontSize: 15, lineHeight: 1.9, color: '#28323c' }}>「{denied ? displayName(denied) : ''}」は、{ACCESS_DENIED}。</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
            <button type="button" style={btn('#5b6773', true)} onClick={() => setDenied(null)}>閉じる</button>
          </div>
        </div>
      </Modal>
    </>
  );
}

/** プロトタイプ用：権限の切替とプロトタイプ確認用のページ（機能一覧／画面遷移図／確認事項・やりとり）への入口。
 *  確認メモのツールバー（メモを置く・確認メモ）と一式にして画面の右下にまとめ、まとめて非表示にできる（画面を見るときに邪魔にならないように）。
 *  非表示のあいだは、右下にマウスを載せたときだけ、表示に戻すボタンを出す。製品のメニューやフッターには置かない、本番の画面要素ではない仕掛け */
function RoleSwitchBar({ review, guard }: { /** 確認用アカウント：確認事項・やりとりへの入口と確認メモを出さない */ review: boolean; /** 未保存の変更があれば確認してから実行する */ guard: (go: () => void) => void }) {
  const s = useSession();
  const hidden = useProtoDockHidden();
  const barRef = useRef<HTMLDivElement>(null);
  // バーの高さから、確認メモのツールバーを置く高さ（--proto-bar-top）と、画面の下に固定する部品（印刷画面のボタンなど）が避ける高さ（--proto-dock-space）を知らせる
  useLayoutEffect(() => {
    const r = document.documentElement.style;
    const el = barRef.current;
    if (hidden || !el) { r.setProperty('--proto-dock-space', '0px'); r.removeProperty('--proto-bar-top'); return () => { r.removeProperty('--proto-dock-space'); }; }
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-zoom')) || 1;
    const set = () => {
      const top = 18 + el.getBoundingClientRect().height / zoom + 8;
      r.setProperty('--proto-bar-top', `${Math.round(top)}px`);
      r.setProperty('--proto-dock-space', `${Math.round(top + (review ? 0 : 52))}px`);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => { ro.disconnect(); r.removeProperty('--proto-dock-space'); r.removeProperty('--proto-bar-top'); };
  }, [hidden, review]);
  const ROLES: { key: typeof s.role; label: string; hint: string; accent: string }[] = [
    { key: '入力可', label: '入力権限', hint: '伝票の入力・訂正・削除ができる', accent: '#1f7a52' },
    { key: '参照のみ', label: '参照のみ権限', hint: '閲覧のみ（訂正・削除・入換は無効表示）', accent: '#b7791f' },
  ];
  const caption: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#8290a0', letterSpacing: '.03em', padding: '0 4px 0 6px' };
  if (hidden) {
    return (
      <div className="proto-dock-zone" data-proto-dock-zone>
        <button type="button" className="proto-dock-reveal" data-proto-dock-show onClick={() => setProtoDockHidden(false)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
          確認用の表示
        </button>
      </div>
    );
  }
  return (
    <div ref={barRef} data-proto-dock title="プロトタイプ用：利用者権限の表示確認" style={{ position: 'fixed', right: 18, bottom: 'calc(18px + var(--bottom-panel-space, 0px))', zIndex: 200, display: 'flex', alignItems: 'center', gap: 2, padding: 4, width: 'max-content', maxWidth: 'calc(100vw - 24px)', whiteSpace: 'nowrap', background: '#fff', border: '1px solid #dde4ea', borderRadius: 12, boxShadow: '0 6px 22px rgba(30,50,70,.16)' }}>
      <span style={caption}>権限の表示確認</span>
      {ROLES.map((r) => {
        const on = s.role === r.key;
        return (
          <button key={r.key} type="button" onClick={() => setSession({ role: r.key })} title={r.hint} style={{ padding: '7px 12px', border: 'none', borderRadius: 9, cursor: 'pointer', fontFamily: 'inherit', fontSize: 14, fontWeight: 700, background: on ? r.accent : 'transparent', color: on ? '#fff' : '#5b6773', transition: 'background .12s, color .12s' }}>{r.label}</button>
        );
      })}
      <span style={{ width: 1, alignSelf: 'stretch', background: '#e2e8ee', margin: '4px 6px' }} />
      <span style={caption}>プロトタイプ確認用</span>
      {([['features', '機能一覧'], ['flow', '画面遷移図'], ['issues', '確認事項・やりとり']] as const).filter(([key]) => !review || key !== 'issues').map(([key, label]) => (
        <button key={key} type="button" className="btn-outline" data-proto-link={key} onClick={() => guard(() => { clearUnsaved(); window.location.href = '?page=' + key; })} title="プロトタイプ確認用のページ（製品の機能ではありません）" style={{ padding: '7px 8px', border: 'none', borderRadius: 7, cursor: 'pointer', fontFamily: 'inherit', background: 'transparent', color: '#3d4a56', fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>{label}</button>
      ))}
      <span style={{ width: 1, alignSelf: 'stretch', background: '#e2e8ee', margin: '4px 2px 4px 6px' }} />
      <IconButton icon="eyeOff" label={review ? '確認用の表示を隠す' : '確認用の表示とメモを隠す'} above size={32} data-proto-dock-hide onClick={() => setProtoDockHidden(true)} />
    </div>
  );
}
