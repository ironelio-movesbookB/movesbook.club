import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Frame } from './stories';
import { getPitchPlayer, type PitchPalette } from './pitchSettings';
import styles from './pitch.module.css';

type Position = Frame['positions'][number];
type MovePlayer = (index: number, position: Position) => void;

const keyOffsets: Record<string, Position> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function clampPosition(x: number, y: number): Position {
  // Fixed percentage margins fit the marker at every pitch size (see .draggable).
  return [Math.max(3, Math.min(97, x)), Math.max(6, Math.min(94, y))];
}

export default function FootballPitch({
  frame, palette, thumbnail = false, onPlayerMove, onPlayerEdit,
}: {
  frame: Frame;
  palette: PitchPalette;
  thumbnail?: boolean;
  onPlayerMove?: MovePlayer;
  onPlayerEdit?: (index: number) => void;
}) {
  const drag = useRef<AbortController | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const interactive = !thumbnail && Boolean(onPlayerMove);

  useEffect(() => () => drag.current?.abort(), []);

  function startDrag(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (drag.current || !event.isPrimary || event.button !== 0 || !onPlayerMove) return;

    const marker = event.currentTarget;
    const field = marker.parentElement;
    if (!field) return;

    const rect = marker.getBoundingClientRect();
    const offsetX = event.clientX - (rect.left + rect.width / 2);
    const offsetY = event.clientY - (rect.top + rect.height / 2);
    const { pointerId } = event;
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const updatePosition = onPlayerMove;

    function move(pointer: globalThis.PointerEvent) {
      if (pointer.pointerId !== pointerId || !field) return;

      const bounds = field.getBoundingClientRect();
      const x = (pointer.clientX - offsetX - bounds.left) / bounds.width * 100;
      const y = (pointer.clientY - offsetY - bounds.top) / bounds.height * 100;
      updatePosition(index, clampPosition(x, y));
    }

    function stop(pointer?: globalThis.PointerEvent) {
      if (pointer && pointer.pointerId !== pointerId) return;

      controller.abort();
      drag.current = null;
      setDraggedIndex(null);
    }

    marker.setPointerCapture(pointerId);
    drag.current = controller;
    setDraggedIndex(index);
    window.addEventListener('pointermove', move, options);
    window.addEventListener('pointerup', stop, options);
    window.addEventListener('pointercancel', stop, options);
    window.addEventListener('blur', () => stop(), options);
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLButtonElement>, index: number, [x, y]: Position) {
    const offset = keyOffsets[event.key];
    if (!offset) return;

    event.preventDefault();
    onPlayerMove?.(index, clampPosition(x + offset[0], y + offset[1]));
  }

  return (
    <div
      className={`${styles.pitch} ${thumbnail ? styles.thumbnail : ''}`}
      style={{ background: `repeating-linear-gradient(90deg, ${palette.stripes[0]} 0% 10%, ${palette.stripes[1]} 10% 20%)` }}
      role={thumbnail ? undefined : interactive ? 'group' : 'img'}
      aria-hidden={thumbnail || undefined}
      aria-label={thumbnail ? undefined : `Football pitch, ${frame.title}, with ${frame.positions.length} players`}
    >
      <div className={styles.field}>
        <i className={styles.halfway} />
        <i className={styles.circle} />
        <i className={styles.centerSpot} />
        <i className={`${styles.penaltyArea} ${styles.left}`} />
        <i className={`${styles.penaltyArea} ${styles.right}`} />
        <i className={`${styles.goalArea} ${styles.left}`} />
        <i className={`${styles.goalArea} ${styles.right}`} />
        <i className={`${styles.goal} ${styles.left}`} />
        <i className={`${styles.goal} ${styles.right}`} />
        <div className={styles.players}>
          {frame.positions.map(([x, y], index) => {
            const { team, number, color, textColor, role, photo, borderColor } = getPitchPlayer(palette, index);
            const style = {
              left: `${x}%`, top: `${y}%`, backgroundColor: color, color: textColor,
              backgroundImage: photo ? `url("${photo}")` : undefined,
              borderColor: photo ? borderColor : undefined,
            };
            const playerClass = `${styles.player} ${photo ? styles.photo : ''}`;
            return interactive ? (
              <button
                key={index}
                type="button"
                aria-label={`${team} team player ${number}, ${role}`}
                aria-haspopup={onPlayerEdit ? 'dialog' : undefined}
                title={onPlayerEdit ? 'Double-click to edit player' : undefined}
                className={`${playerClass} ${styles.draggable} ${draggedIndex === index ? styles.dragging : ''}`}
                style={style}
                onPointerDown={(event) => startDrag(event, index)}
                onDoubleClick={() => onPlayerEdit?.(index)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    if (onPlayerEdit) {
                      event.preventDefault();
                      onPlayerEdit(index);
                    }
                    return;
                  }
                  moveWithKeyboard(event, index, [x, y]);
                }}
              >
                {!photo && number}
              </button>
            ) : (
              <span key={index} className={playerClass} style={style}>
                {!thumbnail && !photo && number}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
