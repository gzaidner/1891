import React from 'react';
import {
  useDraggable, useDroppable, PointerSensor, TouchSensor, KeyboardSensor, useSensor, useSensors,
} from '@dnd-kit/core';

export function useBoardSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor),
  );
}

// A draggable chip. `options` feeds a small "move to" select so the same action works by tapping.
export function Card({ id, label, count, muted, options, current, onMove, onRemove }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return (
    <div ref={setNodeRef} className={'card' + (isDragging ? ' dragging' : '') + (muted ? ' muted' : '')}>
      <span className="card-grip" {...listeners} {...attributes} aria-label="גרור">⠿</span>
      <span className="card-label" {...listeners}>{label}</span>
      {count !== undefined && <span className="badge">{count}</span>}
      {options && (
        <select className="card-move" value={current} onChange={e => onMove(e.target.value)} aria-label="העבר אל">
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      )}
      {onRemove && <button className="card-x" onClick={onRemove} aria-label="הסר">×</button>}
    </div>
  );
}

export function CardGhost({ label, count }) {
  return (
    <div className="card ghost">
      <span className="card-grip">⠿</span>
      <span className="card-label">{label}</span>
      {count !== undefined && <span className="badge">{count}</span>}
    </div>
  );
}

export function Zone({ id, className = '', children, empty }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const has = React.Children.count(children) > 0;
  return (
    <div ref={setNodeRef} className={`zone ${className} ${isOver ? 'over' : ''}`}>
      {has ? children : <div className="zone-empty">{empty || 'גררו לכאן'}</div>}
    </div>
  );
}
