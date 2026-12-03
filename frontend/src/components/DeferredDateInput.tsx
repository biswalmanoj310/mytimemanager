import React, { useState, useEffect, useRef, useCallback } from 'react';

// Reports a date change only once the picker is dismissed (page pointer activity, blur or Enter), so month arrows don't save and re-render the row mid-navigation.
const DeferredDateInput = ({ value, onChange, onBlur, onKeyDown, ...rest }: React.InputHTMLAttributes<HTMLInputElement>) => {
  const [draft, setDraft] = useState(String(value ?? ''));
  const [dirty, setDirty] = useState(false);
  const pending = useRef<React.ChangeEvent<HTMLInputElement> | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!pending.current) setDraft(String(value ?? ''));
  }, [value]);

  const commit = useCallback(() => {
    const ev = pending.current;
    if (!ev) return;
    pending.current = null;
    setDirty(false);
    onChangeRef.current?.(ev);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    // The native picker popup does not send events to the page, so any page pointer event means it closed.
    document.addEventListener('pointermove', commit);
    document.addEventListener('pointerdown', commit);
    return () => {
      document.removeEventListener('pointermove', commit);
      document.removeEventListener('pointerdown', commit);
    };
  }, [dirty, commit]);

  useEffect(() => commit, [commit]);

  return (
    <input
      {...rest}
      type="date"
      value={draft}
      onChange={(e) => {
        pending.current = e;
        setDraft(e.target.value);
        setDirty(true);
      }}
      onBlur={(e) => {
        commit();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        onKeyDown?.(e);
      }}
    />
  );
};

export default DeferredDateInput;
