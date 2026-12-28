'use client';

import React, { useEffect, useRef } from 'react';

export function NativeModalDialog({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  lightDismiss = true,
  align = 'bottom-sheet',
  contentClassName = '',
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  lightDismiss?: boolean;
  align?: 'center' | 'top' | 'bottom-sheet';
  contentClassName?: string;
  children: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    // Handle outside-panel clicks directly since <dialog> spans the full viewport
    let removeLightDismiss: (() => void) | undefined;
    if (lightDismiss) {
      const isOutside = (e: PointerEvent) => {
        const panel = panelRef.current;
        if (!panel) return false;
        const r = panel.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = isOutside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && isOutside(e) && dialog.open) {
          dialog.close();
        }
        pressedOutside = false;
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      removeLightDismiss = () => {
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removeLightDismiss?.();
    };
  }, [lightDismiss]);

  const alignClasses =
    align === 'top'
      ? 'items-start justify-center pt-16 sm:pt-20 px-4 pb-4'
      : align === 'center'
        ? 'justify-center p-4'
        : 'justify-center p-0 sm:p-4';

  const panelAlignClass =
    align === 'top' ? '' : align === 'center' ? 'my-auto' : 'mt-auto sm:my-auto';

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabelledBy ? undefined : ariaLabel}
      aria-labelledby={ariaLabelledBy}
      className={`arcade-dialog w-full h-full flex overflow-y-auto overscroll-contain ${alignClasses}`}
      {...({ closedby: lightDismiss ? 'any' : 'closerequest' } as Record<string, unknown>)}
    >
      {open ? (
        <div ref={panelRef} className={`${panelAlignClass} ${contentClassName}`.trim()}>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
