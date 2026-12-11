import type { CSSProperties, ReactNode } from 'react';
import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers';
import { CSS } from '@dnd-kit/utilities';
import './SortableCards.css';

// A tool's expression list, reordered by dragging a line by its number rail (dnd-kit). A drag starts
// after the pointer has moved a few pixels, so the rail's own buttons (the colour swatch) still
// take clicks; the keyboard works too (Space on a focused rail, then the arrows).

/** The list: `ids` in order (the lines that can move); onMove(from, to) when one is dropped elsewhere. */
export function SortableCards({ ids, onMove, children }: { ids: string[]; onMove: (from: string, to: string) => void; children: ReactNode }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id && ids.includes(String(over.id))) onMove(String(active.id), String(over.id));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  );
}

/** One line of the list: `ref` and `style` go on the card, `handle` on its number rail. `disabled`
 *  for the empty line at the end, which stays last. */
export function useSortableCard(id: string, disabled: boolean) {
  // Off for both: the empty line can't be picked up, nor be a place to drop on (below it).
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: { draggable: disabled, droppable: disabled } });
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    zIndex: isDragging ? 5 : undefined,
    position: isDragging ? 'relative' : undefined,
  };
  const handle = disabled ? {} : { ...attributes, ...listeners, 'aria-roledescription': 'line', title: 'Drag to move this line' };
  return { ref: setNodeRef, style, handle, dragging: isDragging };
}
