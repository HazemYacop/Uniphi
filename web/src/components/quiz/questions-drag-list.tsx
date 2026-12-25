"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  reorderQuizQuestionsAction,
  type QuizActionState,
} from "@/lib/actions/quizzes";
import { useToast } from "@/components/ui/toast-provider";

export type DragQuestionItem = {
  id: string;
  node: ReactNode;
};

const EMPTY_STATE: QuizActionState = { error: null, success: null };

export default function QuestionsDragList({
  quizId,
  items,
  canDrag,
}: {
  quizId: string;
  items: DragQuestionItem[];
  canDrag: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const incomingIds = items.map((item) => item.id);
  const incomingKey = incomingIds.join("|");
  const [order, setOrder] = useState<string[]>(incomingIds);
  const orderRef = useRef(order);
  const savedOrderRef = useRef(incomingIds);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const draggedIdRef = useRef<string | null>(null);
  const flipRectsRef = useRef<Map<string, number> | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  useEffect(() => {
    const current = orderRef.current;
    const same =
      current.length === incomingIds.length &&
      incomingIds.every((id) => current.includes(id));
    if (!same) {
      orderRef.current = incomingIds;
      savedOrderRef.current = incomingIds;
      setOrder(incomingIds);
    } else {
      savedOrderRef.current = incomingIds;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingKey]);

  useLayoutEffect(() => {
    const before = flipRectsRef.current;
    if (!before) return;
    flipRectsRef.current = null;
    for (const id of order) {
      const element = rowRefs.current.get(id);
      const oldTop = before.get(id);
      if (!element || oldTop === undefined) continue;
      const delta = oldTop - element.getBoundingClientRect().top;
      if (Math.abs(delta) < 1) continue;
      element.style.transition = "none";
      element.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        element.style.transition =
          "transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1)";
        element.style.transform = "";
      });
    }
  }, [order]);

  function commitOrder(next: string[]) {
    orderRef.current = next;
    setOrder(next);
  }

  function moveItem(fromIndex: number, toIndex: number) {
    const current = orderRef.current;
    if (
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex === toIndex ||
      fromIndex >= current.length ||
      toIndex >= current.length
    ) {
      return;
    }
    const before = new Map<string, number>();
    for (const id of current) {
      const element = rowRefs.current.get(id);
      if (element) before.set(id, element.getBoundingClientRect().top);
    }
    const next = [...current];
    const [id] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, id);
    flipRectsRef.current = before;
    commitOrder(next);
  }

  function startDragging(id: string, event: ReactPointerEvent<HTMLDivElement>) {
    if (!canDrag) return;
    const target = event.target as HTMLElement | null;
    if (
      target?.closest(
        "input, textarea, button, select, a, label, [role='menu'], dialog"
      )
    ) {
      return;
    }
    event.preventDefault();
    draggedIdRef.current = id;
    setDraggingId(id);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function continueDragging(event: ReactPointerEvent<HTMLDivElement>) {
    const draggedId = draggedIdRef.current;
    if (!draggedId) return;
    const current = orderRef.current;
    const fromIndex = current.indexOf(draggedId);
    if (fromIndex < 0) return;

    for (let targetIndex = 0; targetIndex < current.length; targetIndex += 1) {
      const element = rowRefs.current.get(current[targetIndex]);
      const bounds = element?.getBoundingClientRect();
      if (!bounds || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        continue;
      }
      const midpoint = bounds.top + bounds.height / 2;
      if (
        (fromIndex < targetIndex && event.clientY > midpoint) ||
        (fromIndex > targetIndex && event.clientY < midpoint)
      ) {
        moveItem(fromIndex, targetIndex);
      }
      return;
    }
  }

  async function persistOrder() {
    const next = orderRef.current;
    const saved = savedOrderRef.current;
    const same =
      next.length === saved.length && next.every((id, index) => id === saved[index]);
    if (same) return;

    const formData = new FormData();
    formData.set("quizId", quizId);
    formData.set("order", JSON.stringify(next));
    const result = await reorderQuizQuestionsAction(EMPTY_STATE, formData);
    if (result.error) {
      showToast(result.error, "error");
      commitOrder(savedOrderRef.current);
      router.refresh();
      return;
    }
    savedOrderRef.current = next;
    router.refresh();
  }

  function stopDragging(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const wasDragging = Boolean(draggedIdRef.current);
    draggedIdRef.current = null;
    setDraggingId(null);
    if (wasDragging) void persistOrder();
  }

  const nodeById = new Map(items.map((item) => [item.id, item.node]));

  return (
    <div className="space-y-4">
      {order.map((id) => {
        const isDragging = draggingId === id;
        return (
          <div
            key={id}
            ref={(element) => {
              if (element) rowRefs.current.set(id, element);
              else rowRefs.current.delete(id);
            }}
            onPointerDown={(event) => startDragging(id, event)}
            onPointerMove={continueDragging}
            onPointerUp={stopDragging}
            onPointerCancel={stopDragging}
            onLostPointerCapture={() => {
              if (!draggedIdRef.current) return;
              draggedIdRef.current = null;
              setDraggingId(null);
            }}
            className={`drag-row rounded-[0.95rem] transition-[transform,box-shadow,opacity] duration-200 ease-out ${
              canDrag && items.length > 1
                ? "cursor-grab active:cursor-grabbing"
                : ""
            } ${isDragging ? "drag-row-lifted ring-2 ring-primary/35" : ""}`}
            style={isDragging ? { touchAction: "none" } : undefined}
          >
            {nodeById.get(id)}
          </div>
        );
      })}
    </div>
  );
}
