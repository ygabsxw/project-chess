"use client";

import { Chess, SQUARES, type Color, type Move, type Square } from "chess.js";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { PIECE_NAMES, Piece } from "./Pieces";
import { playMoveSound, preloadMoveSound } from "./board-sound";
import styles from "./Board.module.css";

type BoardProps = {
  fen: string;
  flipped?: boolean;
  lastMove?: string;
  arrow?: string;
  annotation?: { square: string; mark: ReactNode };
  onMove?: (uci: string) => void;
  disabled?: boolean;
};

type DragStart = { square: Square; pointer: number; x: number; y: number };
type Drag = { square: Square; x: number; y: number };
type Selection = { fen: string; square: Square };
type Promotion = { fen: string; moves: Move[] };

const FLIPPED_SQUARES = [...SQUARES].reverse();
const ARROW_KEYS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};
const PROMOTION_ORDER = ["q", "r", "b", "n"];

function moveKey(move: Move): string {
  return move.from + move.to + (move.promotion ?? "");
}

function MoveArrow({ move, squares }: { move: string; squares: Square[] }) {
  const from = squares.findIndex((square) => square === move.slice(0, 2));
  const to = squares.findIndex((square) => square === move.slice(2, 4));
  if (from < 0 || to < 0 || from === to) return null;

  const x = from % 8 + 0.5;
  const y = Math.floor(from / 8) + 0.5;
  const finishX = to % 8 + 0.5;
  const finishY = Math.floor(to / 8) + 0.5;
  const angle = (Math.atan2(finishY - y, finishX - x) * 180) / Math.PI;
  const length = Math.hypot(finishX - x, finishY - y);

  return (
    <svg className={styles.arrow} viewBox="0 0 8 8" aria-hidden="true" focusable="false">
      <path
        transform={`translate(${x} ${y}) rotate(${angle})`}
        d={`M.16-.08H${length - 0.29}v-.16L${length + 0.1} 0l-.39.24v-.16H.16a.08.08 0 0 1 0-.16Z`}
      />
    </svg>
  );
}

function PromotionPicker({
  moves, color, onChoose, onDismiss,
}: {
  moves: Move[];
  color: Color;
  onChoose: (move: Move) => void;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.promotion}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss();
      }}
    >
      <div className={styles.promotionHeader}>
        <p id={titleId}>Promover peão</p>
        <button className={styles.close} type="button" onClick={onDismiss} aria-label="Cancelar promoção">
          ✕
        </button>
      </div>
      <div className={styles.choices}>
        {PROMOTION_ORDER.map((type) => {
          const move = moves.find((candidate) => candidate.promotion === type);
          if (!move?.promotion) return null;
          const name = PIECE_NAMES[move.promotion];

          return (
            <button key={type} type="button" className={styles.choice} onClick={() => onChoose(move)}>
              <Piece type={move.promotion} color={color} />
              {name}
            </button>
          );
        })}
      </div>
    </dialog>
  );
}

export default function Board({ fen, flipped = false, lastMove, arrow, annotation, onMove, disabled = false }: BoardProps) {
  const squares = flipped ? FLIPPED_SQUARES : SQUARES;
  const interactive = Boolean(onMove) && !disabled;
  useEffect(() => {
    if (interactive) preloadMoveSound();
  }, [interactive]);
  const [focusSquare, setFocusSquare] = useState<Square | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [promotion, setPromotion] = useState<Promotion | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const instructionsId = useId();
  const grid = useRef<HTMLDivElement>(null);
  const dragStart = useRef<DragStart | null>(null);
  const suppressPointerClick = useRef(false);
  const position = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);
  const selected = interactive && selection?.fen === fen ? selection.square : null;
  const candidates = selected ? position?.moves({ square: selected, verbose: true }) ?? [] : [];
  const promotionMoves = interactive && promotion?.fen === fen ? promotion.moves : null;
  const activeSquare = focusSquare ?? squares[60];

  if (!position) {
    return <div role="status" className={styles.invalid}>Não foi possível exibir esta posição.</div>;
  }

  const turn = position.turn();

  function selectable(square: Square): boolean {
    return Boolean(interactive && position?.get(square)?.color === turn);
  }

  function focus(square: Square) {
    setFocusSquare(square);
    grid.current?.querySelector<HTMLElement>(`[data-square="${square}"]`)?.focus({ preventScroll: true });
  }

  function commit(move: Move) {
    setSelection(null);
    setPromotion(null);
    void playMoveSound(!!move.captured);
    onMove?.(moveKey(move));
  }

  function tryMove(from: Square, to: Square) {
    const legalMoves = position?.moves({ square: from, verbose: true }).filter((move) => move.to === to) ?? [];
    if (legalMoves.length === 0) return false;
    focus(to);

    if (legalMoves[0].promotion) {
      setPromotion({ fen, moves: legalMoves });
    } else {
      commit(legalMoves[0]);
    }
    return true;
  }

  function select(square: Square) {
    if (!interactive) return;
    if (selected === square) {
      setSelection(null);
    } else if (selectable(square)) {
      setSelection({ fen, square });
    } else if (selected) {
      tryMove(selected, square);
    }
  }

  function handleKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const index = squares.indexOf(target.dataset.square as Square);

    if (index < 0) return;
    if (event.key === "Escape" && selected) {
      event.preventDefault();
      event.stopPropagation();
      setSelection(null);
      return;
    }

    const direction = ARROW_KEYS[event.key];
    if (!direction) return;

    event.preventDefault();
    event.stopPropagation();
    const row = Math.floor(index / 8) + direction[0];
    const col = index % 8 + direction[1];
    if (row >= 0 && row < 8 && col >= 0 && col < 8) {
      focus(squares[row * 8 + col]);
    }
  }

  function beginDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    suppressPointerClick.current = false;
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-square]");
    const square = target?.dataset.square as Square | undefined;
    if (!target || !square || !selectable(square)) return;

    dragStart.current = { square, pointer: event.pointerId, x: event.clientX, y: event.clientY };
    target.setPointerCapture(event.pointerId);
  }

  function updateDrag(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointer !== event.pointerId || !grid.current) return;
    if (!suppressPointerClick.current) {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) < 6) return;
      suppressPointerClick.current = true;
      setSelection({ fen, square: start.square });
    }

    const { top, left } = grid.current.getBoundingClientRect();
    setDrag({ square: start.square, x: event.clientX - left, y: event.clientY - top });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const start = dragStart.current;
    if (!start || start.pointer !== event.pointerId) return;
    dragStart.current = null;
    setDrag(null);

    if (!suppressPointerClick.current || !grid.current || !interactive) return;
    const { top, left, width, height } = grid.current.getBoundingClientRect();
    const col = Math.floor((8 * (event.clientX - left)) / width);
    const row = Math.floor((8 * (event.clientY - top)) / height);
    if (row >= 0 && row < 8 && col >= 0 && col < 8) {
      tryMove(start.square, squares[row * 8 + col]);
    }
  }

  function cancelDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragStart.current?.pointer !== event.pointerId) return;
    dragStart.current = null;
    setDrag(null);
  }

  const draggedPiece = interactive && drag ? position.get(drag.square) : null;
  const boardLabel = `Tabuleiro de xadrez. ${flipped ? "Pretas embaixo." : "Brancas embaixo."} ${turn === "w" ? "Brancas jogam." : "Pretas jogam."}`;

  return (
    <div className={styles.board}>
      <span id={instructionsId} className={styles.instructions}>
        {interactive
          ? "Use as setas para navegar e Enter ou Espaço para escolher a peça e seu destino."
          : "Use as setas para percorrer as casas."}
      </span>
      <div
        ref={grid}
        role="grid"
        aria-label={boardLabel}
        aria-readonly={!interactive}
        aria-describedby={instructionsId}
        className={styles.grid}
        onKeyDown={handleKeyboard}
        onPointerDown={beginDrag}
        onPointerMove={updateDrag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
      >
        {Array.from({ length: 8 }, (_, row) => (
          <div role="row" className={styles.row} key={row}>
            {squares.slice(row * 8, row * 8 + 8).map((square, col) => {
              const piece = position.get(square);
              const label = piece
                ? `${square}, ${PIECE_NAMES[piece.type].toLowerCase()}, ${piece.color === "w" ? "brancas" : "pretas"}`
                : `${square}, vazia`;
              const target = candidates.some((move) => move.to === square);
              const canDrag = selectable(square);
              const highlighted = square === lastMove?.slice(0, 2) || square === lastMove?.slice(2, 4);
              const cellClass = (row + col) % 2 === 0 ? styles.light : styles.dark;
              const squareContents = (
                <>
                  {col === 0 && <span aria-hidden="true" className={styles.rank}>{square[1]}</span>}
                  {row === 7 && <span aria-hidden="true" className={styles.file}>{square[0]}</span>}
                  {piece && !(draggedPiece && drag?.square === square) && <Piece className={styles.piece} {...piece} />}
                  {target && <span aria-hidden="true" className={piece ? styles.capture : styles.target} />}
                  {annotation?.square === square && (
                    <span aria-hidden="true" className={styles.annotation}>{annotation.mark}</span>
                  )}
                </>
              );

              return (
                <div
                  key={square}
                  role="gridcell"
                  className={`${styles.cell} ${cellClass}`}
                  data-highlighted={highlighted || undefined}
                  data-selected={square === selected || undefined}
                  data-square={interactive ? undefined : square}
                  tabIndex={!interactive ? (square === activeSquare ? 0 : -1) : undefined}
                  onFocus={!interactive ? () => setFocusSquare(square) : undefined}
                  aria-label={!interactive ? label : undefined}
                  aria-selected={interactive ? square === selected : undefined}
                >
                  {interactive ? (
                    <button
                      type="button"
                      className={styles.square}
                      data-draggable={canDrag || undefined}
                      data-square={square}
                      tabIndex={square === activeSquare ? 0 : -1}
                      onFocus={() => setFocusSquare(square)}
                      aria-label={target ? `${label}, destino legal` : label}
                      onClick={(event) => {
                        if (suppressPointerClick.current && event.detail > 0) return;
                        select(square);
                      }}
                    >
                      {squareContents}
                    </button>
                  ) : squareContents}
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {arrow && <MoveArrow move={arrow} squares={squares} />}
      {draggedPiece && drag && (
        <div aria-hidden="true" className={styles.ghost} style={{ left: drag.x, top: drag.y }}>
          <Piece className={styles.piece} {...draggedPiece} />
        </div>
      )}
      {promotionMoves && (
        <PromotionPicker moves={promotionMoves} color={turn} onChoose={commit} onDismiss={() => setPromotion(null)} />
      )}
    </div>
  );
}
