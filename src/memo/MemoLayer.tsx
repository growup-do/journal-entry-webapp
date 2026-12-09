// 確認メモ（フロート付箋）
// 画面上の任意の場所にピンを置き、クライアントへの確認事項を残す。クライアント側は回答を書き込める。
// 解決してプロトタイプに反映したら「解決済み」にすると非表示になる（「解決済みも表示」で履歴を確認可）。
// 位置は「ページ幅に対する%（横）」「ページ上端からのpx（縦）」で保存。モーダルやパネルの中に置いたときは、その要素からの相対位置も持つ。
// 置いたときの画面の状態（開いていたモーダル・タブ・パネル）を覚え、同じ状態のときだけ番号を表示する。
// 一覧から番号を選ぶと、その状態になるまでの操作を再生してから表示する（uiContext.ts）。全閲覧者にリアルタイム同期。

import { fireMemoAction } from './memoAction';
import { useProtoDockHidden } from '../store/protoDock';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { useMemos, type Memo } from './useMemos';
import { anchorAt, anchorPos, ctxMatches, currentPath, describeCtx, readCtx, resetHistory, restoreCtx, subscribeCtx, type MemoAnchor, type UiCtx } from './uiContext';

const AMBER = '#d97706';
const AMBER_SOFT = '#fff7e6';
/** Claude（システム）が登録した確認メモの作成者名。人が書いたメモ（GROW UP／チャイルド社）と区別して表示する */
export const SYSTEM_AUTHOR = 'システムからの確認';
const SYS = '#2563c9';
const SYS_SOFT = '#e8f0fb';
const isSys = (author: string) => author === SYSTEM_AUTHOR;
/** 番号の色：GROW UP とシステムからの確認は青、チャイルド社はオレンジ（11/26 鈴木さん指示） */
const noColor = (author: string) => (isSys(author) || author === 'GROW UP' ? SYS : AMBER);
const AuthorChip = ({ author }: { author: string }) => (
  <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: isSys(author) ? SYS_SOFT : '#f1f4f6', color: isSys(author) ? SYS : '#3d4a56', whiteSpace: 'nowrap' }}>{isSys(author) ? '🤖 ' : ''}{author || '—'}</span>
);
const AUTHORS = ['GROW UP', 'チャイルド社'];
/** 画面をまたいで番号を選んだときの復元指示（sessionStorage） */
const RESTORE_KEY = 'memo-restore';

interface Props {
  /** 現在の画面キー（例 'form:単一入力'） */
  screenKey: string;
  /** 画面キー → 表示名 */
  screenLabel: (key: string) => string;
  /** メモ一覧から別画面のメモを選んだときの遷移 */
  onNavigate: (key: string) => void;
  /** 権限の表示確認のバーと一式にして右下にまとめる。まとめて非表示にしたときは、ピン・パネル・ツールバーを出さない */
  docked?: boolean;
}

type Numbered = Memo & { no: number };
/** 新しく置こうとしているメモ */
interface Draft {
  x: number;
  y: number;
  anchor: MemoAnchor | null;
  ctx: UiCtx;
  path: string[];
}
/** ピンのページ座標。left は % の文字列か px */
type Pos = { left: string | number; top: number };

const fmtDate = (ts: number) => {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Cmd/Ctrl+Enter で保存（IME変換中は無視） */
const onCmdEnter = (fn: () => void) => (e: KeyboardEvent<HTMLTextAreaElement>) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
    e.preventDefault();
    fn();
  }
};

/** ピンの位置。モーダル・パネルの中に置いたものは、その要素の今の位置から求める（要素が無ければ null＝表示しない） */
const posOf = (x: number, y: number, anchor: MemoAnchor | null | undefined): Pos | null => {
  if (!anchor) return { left: `${x}%`, top: y };
  return anchorPos(anchor);
};

export function MemoLayer({ screenKey, screenLabel, onNavigate, docked = false }: Props) {
  const dockHidden = useProtoDockHidden() && docked;
  const { memos, loaded, error, add, update, remove } = useMemos();
  const [panelOpen, setPanelOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftText, setDraftText] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  /** 「解決済みも表示」は次に開いたときも引き継ぐ */
  const [showResolved, setShowResolved] = useState(() => {
    try {
      return localStorage.getItem('memo-show-resolved') === '1';
    } catch {
      return false;
    }
  });
  /** 一覧のスクロール欄。スクロール位置を覚えて、次に一覧を開いたとき（画面を移っても）同じ位置から出す */
  const listRef = useRef<HTMLDivElement>(null);
  /** 位置を戻し終えた一覧（未解決のみ／解決済みも）。閉じると空に戻す */
  const scrollDone = useRef('');
  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem('memo-author') || AUTHORS[0];
    } catch {
      return AUTHORS[0];
    }
  });
  /** 今の画面の状態（モーダル・タブ・パネル）。変わるたびに読み直す */
  const [ctxNow, setCtxNow] = useState<UiCtx>(() => readCtx());
  /** レイアウトが変わった回数（モーダル内のピンの位置を計算し直すため） */
  const [, setTick] = useState(0);
  /** 一覧から選んだメモ。状態を再現しきれなくても、この画面では必ずピンとメモを出す */
  const [forceId, setForceId] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      localStorage.setItem('memo-author', author);
    } catch {
      /* 保存できない環境は無視 */
    }
  }, [author]);

  // Esc は「メモを置く」操作の中止だけ。入力中の下書きや開いているメモは閉じない（入力途中の内容を消さない）
  useEffect(() => {
    const h = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setPlacing(false);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // 画面が変わったら操作の記録をやり直す
  useEffect(() => {
    resetHistory();
  }, [screenKey]);

  // 画面の状態・レイアウトの変化を追いかける
  useEffect(() => {
    let raf = 0;
    const bump = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setTick((t) => t + 1));
    };
    const unsub = subscribeCtx(() => {
      setCtxNow(readCtx());
      bump();
    });
    window.addEventListener('resize', bump);
    window.addEventListener('scroll', bump, true);
    return () => {
      unsub();
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', bump, true);
      cancelAnimationFrame(raf);
    };
  }, []);

  // 一覧から選んだメモを閉じたら、普段の表示（状態が合うピンだけ）に戻す
  useEffect(() => {
    if (forceId && openId !== forceId) setForceId(null);
  }, [openId, forceId]);
  useEffect(() => {
    setForceId(null);
  }, [screenKey]);

  const numbered: Numbered[] = useMemo(() => memos.map((m, i) => ({ ...m, no: i + 1 })), [memos]);
  const openCount = memos.filter((m) => m.status === 'open').length;
  const pinsHere = numbered.filter((m) => m.screen === screenKey && (m.id === forceId || ((showResolved || m.status === 'open') && ctxMatches(m.ctx, ctxNow))));
  const openMemo = numbered.find((m) => m.id === openId) ?? null;
  const openPos = openMemo && pinsHere.includes(openMemo) ? pinPos(openMemo) : null;
  const listed = numbered.filter((m) => showResolved || m.status === 'open');
  const scrollKey = `memo-list-scroll:${showResolved ? 'all' : 'open'}`;

  useEffect(() => {
    try {
      localStorage.setItem('memo-show-resolved', showResolved ? '1' : '0');
    } catch {
      /* 保存できない環境は無視 */
    }
  }, [showResolved]);
  // 一覧を開いたとき・表示を切り替えたときは、覚えた位置へ戻す（メモの読込が済んで一覧が出てから1回だけ）
  useLayoutEffect(() => {
    const el = listRef.current;
    if (!panelOpen || !el) {
      scrollDone.current = '';
      return;
    }
    if (scrollDone.current === scrollKey || listed.length === 0) return;
    scrollDone.current = scrollKey;
    let top = 0;
    try {
      top = Number(localStorage.getItem(scrollKey)) || 0;
    } catch {
      /* ignore */
    }
    el.scrollTop = top;
  });
  const saveScroll = () => {
    const el = listRef.current;
    if (!el || scrollDone.current !== scrollKey) return;
    try {
      localStorage.setItem(scrollKey, String(Math.round(el.scrollTop)));
    } catch {
      /* ignore */
    }
  };

  // ポップオーバーを開いたとき、回答欄に既存の回答を読み込む
  useEffect(() => {
    setReplyDraft(openMemo?.reply ?? '');
    // openId が変わったときだけ再読込（他者の編集で上書きしない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId]);

  /** メモの状態を再現してから開く。
   *  再現できないとき（画面がほかの状態になっている等）は、その画面を開き直して最初から再現する。
   *  それでも再現できなければ、置いた位置にピンとメモを出す（どこからでもメモを置いた画面が開く） */
  const restore = async (m: Numbered, hard = false) => {
    const ok = await restoreCtx(m.ctx, m.path);
    setCtxNow(readCtx());
    if (!ok && !hard && m.screen.includes(':')) {
      try {
        sessionStorage.setItem(RESTORE_KEY, JSON.stringify({ id: m.id, at: Date.now(), hard: true }));
        const [mode, pg] = m.screen.split(':');
        window.location.href = `${window.location.pathname}?open=${encodeURIComponent(pg ?? '')}&mode=${mode}`;
        return;
      } catch {
        /* 開き直せない環境では、このまま表示する */
      }
    }
    setForceId(m.id);
    setOpenId(m.id);
    setTimeout(() => {
      const p = pinPos(m);
      const top = p ? p.top : m.y;
      window.scrollTo({ top: Math.max(0, top - 220), behavior: 'smooth' });
    }, 60);
  };

  // 別の画面から番号を選んで来たとき：この画面になったら状態を再現して開く
  useEffect(() => {
    if (!loaded) return;
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(RESTORE_KEY);
    } catch {
      /* ignore */
    }
    if (!raw) return;
    const { id, at, hard } = JSON.parse(raw) as { id: string; at: number; hard?: boolean };
    const m = numbered.find((x) => x.id === id);
    if (!m || m.screen !== screenKey) {
      if (Date.now() - at > 20000) sessionStorage.removeItem(RESTORE_KEY);
      return;
    }
    // 待っている間に一覧が読み直されると、この処理はやり直しになる。予約は実際に開くときに消す（先に消すと開かずに終わる。確認メモ #308）
    const t = setTimeout(() => {
      try { sessionStorage.removeItem(RESTORE_KEY); } catch { /* ignore */ }
      void restore(m, !!hard);
    }, hard ? 500 : 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, screenKey, numbered.length]);

  /** ピンの位置。一覧から選んだメモは、結び付けた要素が見つからなくても置いた位置に出す */
  function pinPos(m: Numbered): Pos | null {
    return posOf(m.x, m.y, m.anchor) ?? (m.id === forceId ? { left: `${Math.min(96, Math.max(4, m.x))}%`, top: m.y } : null);
  }
  const startPlacing = () => {
    setPlacing(true);
    setDraft(null);
    setOpenId(null);
    setPanelOpen(false);
  };
  const onPlaceClick = (e: MouseEvent<HTMLDivElement>) => {
    const x = (e.pageX / document.documentElement.scrollWidth) * 100;
    // クリックした位置の要素（モーダル・パネルの中ならその要素）からの相対位置を覚える。オーバーレイを透かして下の要素を見る
    const anchor = anchorAt(e.clientX, e.clientY, overlayRef.current);
    setDraft({ x: Math.min(98, Math.max(2, x)), y: e.pageY, anchor, ctx: readCtx(), path: currentPath() });
    setDraftText('');
    setPlacing(false);
  };
  const saveDraft = async () => {
    if (!draft || !draftText.trim()) return;
    const id = await add({ screen: screenKey, x: draft.x, y: draft.y, text: draftText.trim(), author, ctx: draft.ctx, path: draft.path, anchor: draft.anchor ?? undefined });
    setDraft(null);
    setOpenId(id);
  };
  const goTo = (m: Numbered) => {
    setPanelOpen(false);
    if (m.screen !== screenKey) {
      try {
        sessionStorage.setItem(RESTORE_KEY, JSON.stringify({ id: m.id, at: Date.now() }));
      } catch {
        /* ignore */
      }
      onNavigate(m.screen);
      return;
    }
    void restore(m);
  };
  const resolve = (m: Numbered) => update(m.id, { status: 'resolved', resolvedAt: Date.now() });
  const reopen = (m: Numbered) => update(m.id, { status: 'open', resolvedAt: null });
  const saveReply = (m: Numbered) => update(m.id, { reply: replyDraft.trim() });
  const del = (m: Numbered) => {
    if (confirm(`メモ #${m.no} を削除しますか？（取り消せません）`)) {
      remove(m.id);
      setOpenId(null);
    }
  };

  const popoverPos = (p: Pos): CSSProperties => {
    const right = typeof p.left === 'string' ? parseFloat(p.left) > 62 : p.left > window.innerWidth * 0.62;
    return {
      position: 'absolute',
      left: p.left,
      top: p.top + 12,
      transform: right ? 'translateX(-100%)' : 'none',
      width: 330,
      zIndex: 285,
      pointerEvents: 'auto',
    };
  };
  const pinStyle = (p: Pos): CSSProperties => ({ position: 'absolute', left: p.left, top: p.top, transform: 'translate(-50%, -100%)', width: 28, height: 28, borderRadius: '50% 50% 50% 4px' });
  const draftPos = draft ? posOf(draft.x, draft.y, draft.anchor) : null;
  const openDesc = openMemo ? describeCtx(openMemo.ctx) : '';

  // まとめて非表示にしたら、配置中・開いているメモ・一覧パネルを閉じる
  useEffect(() => { if (dockHidden) { setPlacing(false); setPanelOpen(false); setDraft(null); setOpenId(null); } }, [dockHidden]);
  if (dockHidden) return null;
  return (
    <>
      {/* ピン（ページ座標に絶対配置） */}
      <div data-memo-layer style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: 0, zIndex: 280, pointerEvents: 'none' }}>
        {pinsHere.map((m) => {
          const p = pinPos(m);
          if (!p) return null;
          const resolved = m.status === 'resolved';
          const active = m.id === openId;
          return (
            <button
              key={m.id}
              type="button"
              title={m.text}
              onClick={() => setOpenId(active ? null : m.id)}
              style={{
                ...pinStyle(p),
                pointerEvents: 'auto',
                border: '2px solid #fff',
                background: resolved ? '#9aa5b1' : noColor(m.author),
                color: '#fff',
                fontWeight: 700,
                fontSize: 14,
                fontFamily: 'inherit',
                cursor: 'pointer',
                boxShadow: active ? `0 0 0 4px rgba(217,119,6,.25), 0 4px 12px rgba(0,0,0,.25)` : '0 4px 12px rgba(0,0,0,.25)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {m.no}
            </button>
          );
        })}

        {/* 既存メモのポップオーバー */}
        {openMemo && openPos && (
          <div style={{ ...popoverPos(openPos), ...cardStyle }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={noBadge(openMemo.status === 'resolved', openMemo.author)}>#{openMemo.no}</span>
              <AuthorChip author={openMemo.author} />
              <span style={{ fontSize: 12, color: '#9aa5b1' }}>{fmtDate(openMemo.createdAt)}</span>
              <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: openMemo.status === 'resolved' ? '#f1f4f6' : AMBER_SOFT, color: openMemo.status === 'resolved' ? '#7a8794' : AMBER }}>
                {openMemo.status === 'resolved' ? '解決済み' : '確認中'}
              </span>
            </div>
            {openDesc && <div style={{ fontSize: 12, color: '#8290a0', marginBottom: 6 }}>置いた状態：{openDesc}</div>}
            <div style={{ fontSize: 14, lineHeight: 1.65, whiteSpace: 'pre-wrap', color: '#22303c', marginBottom: 12 }}>{openMemo.text}</div>
            {/* メモのボタン：押すとメモを閉じ、画面に合図を送る（例：警告画面を見本の金額で表示。確認メモ #384〜#386） */}
            {openMemo.action && (
              <div style={{ marginBottom: 12 }}>
                <button type="button" data-memo-action={openMemo.action.event} onClick={() => { const ev = openMemo.action!.event; setOpenId(null); setTimeout(() => fireMemoAction(ev), 0); }} style={{ padding: '7px 16px', borderRadius: 8, border: 'none', background: '#1f7a52', color: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>{openMemo.action.label}</button>
              </div>
            )}

            <div style={{ borderTop: '1px solid #eef2f5', paddingTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#8290a0', marginBottom: 5 }}>回答・コメント</div>
              <textarea
                value={replyDraft}
                onChange={(e) => setReplyDraft(e.target.value)}
                onKeyDown={onCmdEnter(() => saveReply(openMemo))}
                placeholder="回答を入力（⌘/Ctrl + Enter で保存）"
                rows={3}
                style={textareaStyle}
              />
              <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => saveReply(openMemo)} disabled={replyDraft.trim() === (openMemo.reply || '')} style={btn(AMBER, true)}>
                  回答を保存
                </button>
                {openMemo.status === 'open' ? (
                  <button type="button" onClick={() => resolve(openMemo)} style={btn('#1f7a52', true)}>
                    ✓ 解決済みにする
                  </button>
                ) : (
                  <button type="button" onClick={() => reopen(openMemo)} style={btn('#5b6773')}>
                    未解決に戻す
                  </button>
                )}
                <button type="button" onClick={() => del(openMemo)} style={{ ...btn('#c0392b'), marginLeft: 'auto' }}>
                  削除
                </button>
                <button type="button" onClick={() => setOpenId(null)} style={btn('#5b6773')}>
                  閉じる
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 新規メモのポップオーバー */}
        {draft && draftPos && (
          <>
            <div style={{ ...pinStyle(draftPos), border: '2px dashed #fff', background: AMBER, boxShadow: '0 4px 12px rgba(0,0,0,.25)', opacity: 0.8 }} />
            <div style={{ ...popoverPos(draftPos), ...cardStyle }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>確認メモを追加</span>
                <select value={author} onChange={(e) => setAuthor(e.target.value)} style={{ marginLeft: 'auto', fontSize: 14, fontFamily: 'inherit', padding: '3px 6px', border: '1px solid #cfd8e0', borderRadius: 6, background: '#fff' }}>
                  {AUTHORS.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              {describeCtx(draft.ctx) && <div style={{ fontSize: 12, color: '#8290a0', marginBottom: 6 }}>置く状態：{describeCtx(draft.ctx)}（この状態のときだけ番号を表示します）</div>}
              <textarea
                autoFocus
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={onCmdEnter(saveDraft)}
                placeholder="確認したい内容を入力（⌘/Ctrl + Enter で保存）"
                rows={4}
                style={textareaStyle}
              />
              <div style={{ display: 'flex', gap: 6, marginTop: 8, justifyContent: 'flex-end' }}>
                <button type="button" onClick={() => setDraft(null)} style={btn('#5b6773')}>
                  キャンセル
                </button>
                <button type="button" onClick={saveDraft} disabled={!draftText.trim()} style={btn(AMBER, true)}>
                  保存
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 配置モードのオーバーレイ */}
      {placing && (
        <div ref={overlayRef} data-memo-layer onClick={onPlaceClick} style={{ position: 'fixed', inset: 0, zIndex: 290, cursor: 'crosshair', background: 'rgba(217,119,6,.06)' }}>
          <div style={{ position: 'fixed', top: 14, left: '50%', transform: 'translateX(-50%)', background: '#22303c', color: '#fff', padding: '8px 16px', borderRadius: 10, fontSize: 14, fontWeight: 600, boxShadow: '0 6px 20px rgba(0,0,0,.25)' }}>
            メモを貼りたい場所をクリック（Esc で中止）
          </div>
        </div>
      )}

      {/* 一覧パネル */}
      {panelOpen && (
        <div data-memo-layer style={{ position: 'fixed', right: 18, bottom: 'calc(calc(var(--proto-bar-top, 18px) + var(--entry-sheet-space, 0px)) + 52px)', width: 350, maxHeight: '62vh', zIndex: 300, ...cardStyle, padding: 0, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid #eef2f5' }}>
            <span style={{ fontWeight: 700, fontSize: 14 }}>確認メモ</span>
            <span style={{ fontSize: 12, color: '#8290a0' }}>未解決 {openCount} 件</span>
            <label style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#5b6773', cursor: 'pointer' }}>
              <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
              解決済みも表示
            </label>
          </div>
          <div ref={listRef} data-memo-list onScroll={saveScroll} style={{ overflowY: 'auto', flex: 1 }}>
            {listed.length === 0 && <div style={{ padding: '28px 14px', textAlign: 'center', color: '#9aa5b1', fontSize: 14 }}>{showResolved ? 'メモはありません。' : '未解決のメモはありません。'}</div>}
            {listed.map((m) => {
              const resolved = m.status === 'resolved';
              const desc = describeCtx(m.ctx);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => goTo(m)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', border: 'none', borderBottom: '1px solid #f1f4f6', background: m.id === openId ? AMBER_SOFT : '#fff', cursor: 'pointer', fontFamily: 'inherit', opacity: resolved ? 0.6 : 1 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 4 }}>
                    <span style={noBadge(resolved, m.author)}>#{m.no}</span>
                    <AuthorChip author={m.author} />
                    <span style={{ fontSize: 12, color: '#8290a0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{screenLabel(m.screen)}</span>
                    {m.reply && <span style={{ marginLeft: 'auto', fontSize: 12, color: '#1f7a52', fontWeight: 700, flex: 'none' }}>回答あり</span>}
                    {resolved && <span style={{ marginLeft: m.reply ? 6 : 'auto', fontSize: 12, color: '#7a8794', fontWeight: 700, flex: 'none' }}>解決済み</span>}
                  </div>
                  {desc && <div style={{ fontSize: 12, color: '#9aa5b1', marginBottom: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{desc}状態</div>}
                  <div style={{ fontSize: 14, color: '#22303c', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.text}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* エラー */}
      {error && (
        <div data-memo-layer style={{ position: 'fixed', right: 18, bottom: panelOpen ? 'calc(62vh + calc(var(--proto-bar-top, 18px) + var(--entry-sheet-space, 0px)) + 62px)' : 'calc(calc(var(--proto-bar-top, 18px) + var(--entry-sheet-space, 0px)) + 52px)', zIndex: 301, background: '#fdeee9', border: '1px solid #e6cfc7', color: '#c0392b', padding: '8px 12px', borderRadius: 8, fontSize: 14, maxWidth: 350 }}>
          {error}
        </div>
      )}

      {/* ツールバー（右下固定。権限の表示確認のバーのすぐ上に置く） */}
      <div data-memo-layer data-memo-toolbar style={{ position: 'fixed', right: 18, bottom: 'calc(var(--proto-bar-top, 18px) + var(--entry-sheet-space, 0px))', zIndex: 300, display: 'flex', gap: 8 }}>
        <button type="button" onClick={placing ? () => setPlacing(false) : startPlacing} style={{ ...toolBtn, background: placing ? '#22303c' : '#fff', color: placing ? '#fff' : AMBER, border: `1px solid ${placing ? '#22303c' : '#f3d9b0'}` }}>
          {placing ? '配置を中止' : '＋ メモを置く'}
        </button>
        <button type="button" onClick={() => setPanelOpen((o) => !o)} style={{ ...toolBtn, background: panelOpen ? AMBER : '#fff', color: panelOpen ? '#fff' : '#22303c', border: `1px solid ${panelOpen ? AMBER : '#dde4ea'}` }}>
          確認メモ
          <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 20, height: 20, padding: '0 6px', borderRadius: 10, background: panelOpen ? '#fff' : AMBER, color: panelOpen ? AMBER : '#fff', fontSize: 12, fontWeight: 700 }}>{openCount}</span>
        </button>
      </div>
    </>
  );
}

const cardStyle: CSSProperties = {
  background: '#fff',
  border: '1px solid #dde4ea',
  borderRadius: 12,
  boxShadow: '0 12px 36px rgba(24,42,62,.22)',
  padding: 14,
  fontFamily: "'Noto Sans JP', sans-serif",
  color: '#22303c',
};
const textareaStyle: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '8px 10px',
  border: '1px solid #cfd8e0',
  borderRadius: 8,
  fontSize: 14,
  fontFamily: 'inherit',
  lineHeight: 1.6,
  resize: 'vertical',
  outline: 'none',
  color: '#22303c',
};
const toolBtn: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  height: 40,
  padding: '0 16px',
  borderRadius: 11,
  fontSize: 14,
  fontWeight: 700,
  fontFamily: 'inherit',
  cursor: 'pointer',
  boxShadow: '0 6px 22px rgba(30,50,70,.16)',
};
const noBadge = (resolved: boolean, author: string): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 24,
  height: 20,
  padding: '0 6px',
  borderRadius: 10,
  background: resolved ? '#9aa5b1' : noColor(author),
  color: '#fff',
  fontSize: 12,
  fontWeight: 700,
  flex: 'none',
});
const btn = (color: string, solid = false): CSSProperties => ({
  padding: '6px 11px',
  borderRadius: 7,
  fontSize: 14,
  fontWeight: 700,
  fontFamily: 'inherit',
  cursor: 'pointer',
  background: solid ? color : '#fff',
  color: solid ? '#fff' : color,
  border: `1px solid ${solid ? color : '#cfd8e0'}`,
});
