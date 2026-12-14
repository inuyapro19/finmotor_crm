"use client";

/**
 * Posición del globo de MIA arrastrable: se mide como distancia a los bordes derecho e inferior
 * (así se mantiene pegado a la esquina al cambiar el tamaño de la ventana), se recorta para que
 * nunca quede fuera de la pantalla y se recuerda en este navegador.
 *
 * Un arrastre corto (menos de 6 px) cuenta como clic: el globo se sigue abriendo con un toque.
 */
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

export type DragPos = { right: number; bottom: number };

const MARGIN = 8;
const THRESHOLD = 6;

function read(key: string): DragPos | null {
  try {
    const raw = JSON.parse(window.localStorage.getItem(key) || "null");
    if (raw && Number.isFinite(raw.right) && Number.isFinite(raw.bottom)) return { right: raw.right, bottom: raw.bottom };
  } catch {
    // sin almacenamiento
  }
  return null;
}

function save(key: string, pos: DragPos) {
  try {
    window.localStorage.setItem(key, JSON.stringify(pos));
  } catch {
    // sin almacenamiento
  }
}

export function useDragPosition(storageKey: string, fallback: () => DragPos) {
  const [pos, setPos] = useState<DragPos | null>(null);
  const [dragging, setDragging] = useState(false);
  const size = useRef({ w: 56, h: 56 });
  const drag = useRef<{ x: number; y: number; start: DragPos; moved: boolean; id: number } | null>(null);
  const suppressClick = useRef(false);

  const clamp = useCallback((p: DragPos): DragPos => {
    const maxRight = Math.max(MARGIN, window.innerWidth - size.current.w - MARGIN);
    const maxBottom = Math.max(MARGIN, window.innerHeight - size.current.h - MARGIN);
    return {
      right: Math.round(Math.min(Math.max(p.right, MARGIN), maxRight)),
      bottom: Math.round(Math.min(Math.max(p.bottom, MARGIN), maxBottom)),
    };
  }, []);

  // Posición inicial (solo en el navegador) y recorte al cambiar el tamaño de la ventana.
  useEffect(() => {
    let alive = true;
    const place = () => {
      if (alive) setPos((p) => clamp(p ?? read(storageKey) ?? fallback()));
    };
    const frame = window.requestAnimationFrame(place);
    window.addEventListener("resize", place);
    return () => {
      alive = false;
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
    };
  }, [clamp, fallback, storageKey]);

  const measure = useCallback((el: HTMLElement | null) => {
    if (el) size.current = { w: el.offsetWidth || 56, h: el.offsetHeight || 56 };
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      if (!pos || (e.pointerType === "mouse" && e.button !== 0)) return;
      measure(e.currentTarget);
      drag.current = { x: e.clientX, y: e.clientY, start: pos, moved: false, id: e.pointerId };
    },
    [pos, measure],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < THRESHOLD) return;
      if (!d.moved) {
        d.moved = true;
        setDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // puntero ya liberado
        }
      }
      setPos(clamp({ right: d.start.right - dx, bottom: d.start.bottom - dy }));
    },
    [clamp],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = drag.current;
      drag.current = null;
      if (!d || !d.moved) return;
      // Solo el clic que el navegador dispara al soltar (en táctil a veces no llega: por eso expira).
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 250);
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // sin captura
      }
      setPos((p) => {
        if (p) save(storageKey, p);
        return p;
      });
    },
    [storageKey],
  );

  /** Envuelve el onClick: después de arrastrar, el clic que dispara el navegador no abre el chat. */
  const guardClick = useCallback((fn: () => void) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    fn();
  }, []);

  const reset = useCallback(() => {
    const p = clamp(fallback());
    setPos(p);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // sin almacenamiento
    }
  }, [clamp, fallback, storageKey]);

  return {
    pos,
    dragging,
    reset,
    guardClick,
    handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp },
  };
}
