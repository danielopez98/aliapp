import { useEffect, useState } from 'react';
import { useLoveBurst } from '../hooks';

/** Corazón a pantalla completa cuando tu pareja piensa en ti. */
export function LoveBurst() {
  const [visible, setVisible] = useState(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useLoveBurst.subscribe((state, prev) => {
      if (state.seq === prev.seq) return;
      setVisible(state.seq);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        setVisible(0);
      }, 1700);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <>
      <span className="visually-hidden" role="status" aria-live="assertive">
        {visible ? 'Tu pareja está pensando en ti' : ''}
      </span>
      {visible > 0 && (
        <div className="love-burst" aria-hidden="true" key={visible}>
          <span>💗</span>
        </div>
      )}
    </>
  );
}
