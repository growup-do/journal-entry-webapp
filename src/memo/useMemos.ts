// 確認メモのストア（Firestore コレクション 'protoMemos'・リアルタイム同期）
// GROW UP ⇄ クライアント間の「この仕様で合っていますか？」を画面上に貼って残すための仕組み。
// 解決したメモは status='resolved' にして非表示（履歴として残す）。

import type { MemoAction } from './memoAction';
import { useCallback, useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { db } from './firebase';
import { DEP_SCREENS, REGISTER_SCREENS } from '../data';
import type { MemoAnchor, UiCtx } from './uiContext';

/** タブを 1 つずつの画面に分けた画面：分けた先の画面と、どのタブか分からないときの画面 */
const SPLIT: Record<string, { pages: string[]; first: string }> = {
  'form:減価償却': { pages: DEP_SCREENS, first: '減価償却' },
  'form:仕訳辞書': { pages: REGISTER_SCREENS, first: '連続定型仕訳' },
};
/** 分ける前のタブに置いたメモは、分けた先の画面のメモとして扱う（確認メモ #567・#570。保存してある内容は変えない） */
function splitMoved(screen: string, ctx?: UiCtx, path?: string[]) {
  const sp = SPLIT[screen];
  if (!sp) return { screen, ctx, path };
  const pageOf = (k: string) => sp.pages.find((p) => k === p || k.startsWith(p + '（'));
  const stepPage = (st: string) => { const m = /^(?:tab=|menu=機能:)(.+?)(?:#\d+)?$/.exec(st); return m ? (m[1] === '機能一覧' ? '減価償却' : pageOf(m[1])) : undefined; };
  const page = (ctx?.tabs ?? []).map(pageOf).find(Boolean) ?? [...(path ?? [])].reverse().map(stepPage).find(Boolean) ?? sp.first;
  return {
    screen: 'form:' + page,
    ctx: ctx && { ...ctx, tabs: (ctx.tabs ?? []).filter((t) => t !== '機能一覧' && !pageOf(t)) },
    path: path?.filter((st) => !stepPage(st)),
  };
}

export type MemoStatus = 'open' | 'resolved';

export interface Memo {
  id: string;
  /** どの画面に貼ったか（例 'form:単一入力'） */
  screen: string;
  /** 横位置：ページ幅に対する % */
  x: number;
  /** 縦位置：ページ上端からの px */
  y: number;
  text: string;
  author: string;
  reply: string;
  status: MemoStatus;
  createdAt: number;
  resolvedAt: number | null;
  /** 置いたときの画面の状態（開いていたモーダル・タブ・パネル）。無い古いメモは常に表示する */
  ctx?: UiCtx;
  /** その状態に至る操作の列（一覧から選んだときに再生する） */
  path?: string[];
  /** モーダル・パネルの中に置いたときの、その要素からの相対位置 */
  anchor?: MemoAnchor;
  /** メモに出すボタン（押すと画面に合図を送る。memoAction.ts） */
  action?: MemoAction;
}

const uid = () => (crypto?.randomUUID?.() ?? 'm-' + Math.random().toString(36).slice(2) + Date.now().toString(36));

function fbErr(e: unknown): string {
  const code = (e as { code?: string })?.code ?? '';
  if (code.includes('permission-denied')) return 'メモの保存が拒否されました（Firestore ルール）。';
  if (code.includes('unavailable') || code.includes('network')) return '通信に失敗しました。ネットワークをご確認ください。';
  return 'メモの保存でエラー: ' + ((e as Error)?.message ?? String(e));
}

export function useMemos() {
  const [memos, setMemos] = useState<Memo[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'protoMemos'),
      (snap) => {
        // 同じコレクションに保存している「確認事項・やりとり」（type: 'issue'）は確認メモとしては扱わない
        const list = snap.docs.filter((d) => !(d.data() as { type?: string }).type).map((d) => {
          const r = d.data() as Partial<Memo>;
          const moved = splitMoved(r.screen ?? '', r.ctx, r.path);
          return {
            id: d.id,
            screen: moved.screen,
            x: r.x ?? 50,
            y: r.y ?? 200,
            text: r.text ?? '',
            author: r.author ?? '',
            reply: r.reply ?? '',
            status: (r.status ?? 'open') as MemoStatus,
            createdAt: r.createdAt ?? 0,
            resolvedAt: r.resolvedAt ?? null,
            ctx: moved.ctx,
            path: moved.path,
            anchor: r.anchor,
            action: r.action,
          };
        });
        list.sort((a, b) => a.createdAt - b.createdAt);
        setMemos(list);
        setLoaded(true);
        setError('');
      },
      (err) => {
        setError(fbErr(err));
        setLoaded(true);
      },
    );
    return unsub;
  }, []);

  const add = useCallback(async (m: Pick<Memo, 'screen' | 'x' | 'y' | 'text' | 'author'> & Partial<Pick<Memo, 'ctx' | 'path' | 'anchor'>>) => {
    const id = uid();
    try {
      // Firestore は undefined を受け付けないので、値のない項目は除く
      const body = Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined));
      await setDoc(doc(db, 'protoMemos', id), { ...body, reply: '', status: 'open', createdAt: Date.now(), resolvedAt: null });
    } catch (e) {
      setError(fbErr(e));
    }
    return id;
  }, []);

  const update = useCallback(async (id: string, patch: Partial<Omit<Memo, 'id'>>) => {
    try {
      await updateDoc(doc(db, 'protoMemos', id), patch);
    } catch (e) {
      setError(fbErr(e));
    }
  }, []);

  const remove = useCallback(async (id: string) => {
    try {
      await deleteDoc(doc(db, 'protoMemos', id));
    } catch (e) {
      setError(fbErr(e));
    }
  }, []);

  return { memos, loaded, error, add, update, remove };
}
