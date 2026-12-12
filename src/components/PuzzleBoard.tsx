import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  getLegalTargetsFromChess,
  getSideToPlay,
  isPromotionFromChess,
} from "../engine/chessLogic";

export interface BoardArrow {
  from: Square;
  to: Square;
  color: string;
}

interface PuzzleBoardProps {
  puzzleKey: string;
  fen: string;
  orientation: "white" | "black";
  interactive: boolean;
  dimmed?: boolean;
  shakeKey: number;
  highlightSquares?: Record<string, CSSProperties>;
  arrows?: BoardArrow[];
  wrongMoveEvent?: { id: number; text: string } | null;
  onAttemptMove: (
    from: Square,
    to: Square,
    promotion?: "q" | "r" | "b" | "n"
  ) => boolean;
}

interface FloatingPenalty {
  id: number;
  text: string;
  x: number;
  y: number;
}

export function PuzzleBoard({
  puzzleKey,
  fen,
  orientation,
  interactive,
  dimmed = false,
  shakeKey,
  highlightSquares = {},
  arrows = [],
  wrongMoveEvent = null,
  onAttemptMove,
}: PuzzleBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const boardBoxRef = useRef<HTMLDivElement | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const [boardWidth, setBoardWidth] = useState(580);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [rightClicked, setRightClicked] = useState<Record<string, CSSProperties>>(
    {}
  );
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
  } | null>(null);
  const [floatingPenalties, setFloatingPenalties] = useState<FloatingPenalty[]>(
    []
  );
  const boardWidthRef = useRef(boardWidth);
  boardWidthRef.current = boardWidth;
  const lastWrongIdRef = useRef<number | null>(null);
  const penaltyTimersRef = useRef<number[]>([]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const isDesktop = window.innerWidth >= 1024;
      const reservedVertical = isDesktop ? 155 : 220;
      const maxH = Math.max(260, window.innerHeight - reservedVertical);
      const target = Math.min(rect.width, maxH, 680);
      setBoardWidth(Math.max(260, Math.floor(target)));
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener("resize", updateSize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateSize);
    };
  }, []);

  useEffect(() => {
    setSelectedSquare(null);
    setRightClicked({});
    setPendingPromotion(null);
  }, [fen]);

  useEffect(
    () => () => {
      for (const id of penaltyTimersRef.current) {
        window.clearTimeout(id);
      }
      penaltyTimersRef.current = [];
    },
    []
  );

  useEffect(() => {
    if (!wrongMoveEvent || wrongMoveEvent.id === lastWrongIdRef.current) return;
    lastWrongIdRef.current = wrongMoveEvent.id;
    const width = boardWidthRef.current;
    const pos = lastPointerRef.current ?? { x: width / 2, y: width / 2 };
    const clampedX = Math.max(36, Math.min(width - 36, pos.x));
    const clampedY = Math.max(24, Math.min(width - 16, pos.y));
    const item: FloatingPenalty = {
      id: wrongMoveEvent.id,
      text: wrongMoveEvent.text,
      x: clampedX,
      y: clampedY,
    };
    setFloatingPenalties((prev) => [...prev, item]);
    const timer = window.setTimeout(() => {
      setFloatingPenalties((prev) => prev.filter((p) => p.id !== item.id));
    }, 2500);
    penaltyTimersRef.current.push(timer);
  }, [wrongMoveEvent]);

  function recordPointer(e: ReactPointerEvent<HTMLDivElement>) {
    const rect = boardBoxRef.current?.getBoundingClientRect();
    if (!rect) return;
    lastPointerRef.current = {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  const chess = useMemo(() => new Chess(fen), [fen]);
  const turnColor = getSideToPlay(fen) === "white" ? "w" : "b";

  const optionSquares = useMemo(() => {
    if (!interactive || !selectedSquare) return {};
    const targets = getLegalTargetsFromChess(chess, selectedSquare);
    const styles: Record<string, CSSProperties> = {
      [selectedSquare]: {
        backgroundColor: "rgba(214, 158, 46, 0.45)",
      },
    };
    for (const [sq, info] of Object.entries(targets)) {
      styles[sq] = info.isCapture
        ? {
            background:
              "radial-gradient(circle, transparent 58%, rgba(20, 20, 20, 0.34) 60%, rgba(20, 20, 20, 0.34) 74%, transparent 76%)",
          }
        : {
            background:
              "radial-gradient(circle, rgba(20, 20, 20, 0.28) 22%, transparent 25%)",
          };
    }
    return styles;
  }, [chess, interactive, selectedSquare]);

  const checkSquareStyle = useMemo(() => {
    if (!chess.inCheck()) return {};
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = board[r][c];
        if (piece && piece.type === "k" && piece.color === chess.turn()) {
          return {
            [piece.square]: {
              background:
                "radial-gradient(circle, rgba(217, 74, 61, 0.85) 0%, rgba(217, 74, 61, 0.35) 68%, transparent 100%)",
            },
          };
        }
      }
    }
    return {};
  }, [chess]);

  function handleSquareClick(square: Square) {
    setRightClicked({});
    if (!interactive) return;

    if (!selectedSquare) {
      const piece = chess.get(square);
      if (piece && piece.color === turnColor) {
        const targets = getLegalTargetsFromChess(chess, square);
        if (Object.keys(targets).length > 0) {
          setSelectedSquare(square);
        }
      }
      return;
    }

    if (selectedSquare === square) {
      setSelectedSquare(null);
      return;
    }

    const targets = getLegalTargetsFromChess(chess, selectedSquare);
    if (targets[square]) {
      if (isPromotionFromChess(chess, selectedSquare, square)) {
        setPendingPromotion({ from: selectedSquare, to: square });
        return;
      }
      onAttemptMove(selectedSquare, square, "q");
      setSelectedSquare(null);
      return;
    }

    const piece = chess.get(square);
    if (
      piece &&
      piece.color === turnColor &&
      Object.keys(getLegalTargetsFromChess(chess, square)).length > 0
    ) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  }

  function handlePieceDrop(
    sourceSquare: Square,
    targetSquare: Square,
    piece: string
  ): boolean {
    if (!interactive) return false;
    setSelectedSquare(null);
    setRightClicked({});

    const targets = getLegalTargetsFromChess(chess, sourceSquare);
    if (!targets[targetSquare]) return false;

    const promoChar =
      piece.length === 2 && isPromotionFromChess(chess, sourceSquare, targetSquare)
        ? (piece[1].toLowerCase() as "q" | "r" | "b" | "n")
        : "q";

    return onAttemptMove(sourceSquare, targetSquare, promoChar);
  }

  function handlePromotionSelect(piece?: string) {
    if (!pendingPromotion) return false;
    if (piece) {
      const promo = (piece[1]?.toLowerCase() ?? "q") as "q" | "r" | "b" | "n";
      onAttemptMove(pendingPromotion.from, pendingPromotion.to, promo);
    }
    setPendingPromotion(null);
    setSelectedSquare(null);
    return true;
  }

  function handleRightClick(square: Square) {
    const color = "rgba(217, 74, 61, 0.42)";
    setRightClicked((prev) => {
      const next = { ...prev };
      if (next[square]) {
        delete next[square];
      } else {
        next[square] = { backgroundColor: color };
      }
      return next;
    });
  }

  const customArrows = useMemo(
    () => arrows.map((a) => [a.from, a.to, a.color] as [Square, Square, string]),
    [arrows]
  );

  return (
    <div ref={containerRef} className="w-full flex justify-center">
      <div
        ref={boardBoxRef}
        onPointerDown={recordPointer}
        onPointerMove={recordPointer}
        onPointerUp={recordPointer}
        className="relative"
        style={{ width: boardWidth, height: boardWidth }}
      >
        <div
          key={shakeKey}
          className={`w-full h-full rounded overflow-hidden border border-[#302D28] touch-none select-none transition-[opacity,filter] duration-200 ${
            dimmed ? "grayscale opacity-35" : "opacity-100"
          } ${shakeKey > 0 ? "animate-board-shake" : ""}`}
        >
          <div key={puzzleKey} className="animate-board-fade-in w-full h-full">
            <Chessboard
              key={puzzleKey}
              id={`blundermate-board-${puzzleKey}`}
              boardWidth={boardWidth}
              position={fen}
              boardOrientation={orientation}
              arePiecesDraggable={interactive}
              animationDuration={150}
              onSquareClick={handleSquareClick}
              onPieceDrop={handlePieceDrop}
              onSquareRightClick={handleRightClick}
              onPromotionPieceSelect={handlePromotionSelect}
              promotionToSquare={pendingPromotion?.to ?? null}
              showPromotionDialog={Boolean(pendingPromotion)}
              customDarkSquareStyle={{ backgroundColor: "#769656" }}
              customLightSquareStyle={{ backgroundColor: "#EEEED2" }}
              customDropSquareStyle={{
                boxShadow: "inset 0 0 0 3px rgba(217, 74, 61, 0.85)",
              }}
              customSquareStyles={{
                ...checkSquareStyle,
                ...highlightSquares,
                ...optionSquares,
                ...rightClicked,
              }}
              customArrows={customArrows}
            />
          </div>
        </div>

        {floatingPenalties.map((item) => (
          <span
            key={item.id}
            className="animate-float-penalty pointer-events-none select-none absolute z-30 text-xs sm:text-sm font-semibold text-[#60A5FA] whitespace-nowrap drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]"
            style={{ left: item.x, top: item.y }}
          >
            {item.text}
          </span>
        ))}
      </div>
    </div>
  );
}
