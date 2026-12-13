"use client";

import { createContext, useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";

type FormScope = {
  snapshots: Map<HTMLFormElement, string>;
  confirmRecordChange: (form: HTMLFormElement) => Promise<HTMLFormElement[] | null>;
  startSave: () => (() => void) | undefined;
  writePending: boolean;
};

export const StaffForms = createContext<FormScope | null>(null);

export function formSnapshot(form: HTMLFormElement) {
  const values = Array.from(form.elements).flatMap((field) => {
    if (field instanceof HTMLInputElement) {
      return [field.type === "checkbox" || field.type === "radio" ? field.checked : field.value];
    }
    if (field instanceof HTMLSelectElement || field instanceof HTMLTextAreaElement) return [field.value];
    return [];
  });
  return JSON.stringify(values);
}

export type NavigationGuard = (proceed: () => void, refresh?: { userId: number; quiet: boolean }) => void;
type StaffHistoryState = { prabuStaffDetail?: string; prabuInAppGuide?: boolean } | null;

export function useStaffNavigation(
  onLeave: () => void,
  userId: number | undefined,
  navigationGuardRef?: RefObject<NavigationGuard | null>,
) {
  const [snapshots] = useState(() => new Map<HTMLFormElement, string>());
  const entryId = useId();
  const inDetail = useRef(false);
  const closing = useRef<null | (() => void)>(null);
  const restoring = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const safeChoice = useRef<HTMLButtonElement>(null);
  const pending = useRef<{ discard: () => void; keep?: () => void } | null>(null);
  const saving = useRef(false);
  const [asking, setAsking] = useState(false);
  const [writePending, setWritePending] = useState(false);

  const dirtyForms = useCallback((except?: HTMLFormElement) => Array.from(snapshots).flatMap(([form, baseline]) =>
    form !== except && form.isConnected && formSnapshot(form) !== baseline ? [form] : []), [snapshots]);

  const guard = useCallback((proceed: () => void, savedForm?: HTMLFormElement, keep?: () => void) => {
    if (pending.current || saving.current) {
      keep?.();
      return;
    }
    if (dirtyForms(savedForm).length) {
      pending.current = { discard: proceed, keep };
      setAsking(true);
    } else {
      proceed();
    }
  }, [dirtyForms]);

  const confirmRecordChange = useCallback((form: HTMLFormElement) => new Promise<HTMLFormElement[] | null>((resolve) => {
    guard(() => resolve(dirtyForms(form)), form, () => resolve(null));
  }), [guard, dirtyForms]);

  function startSave() {
    if (saving.current) return;
    saving.current = true;
    setWritePending(true);
    return () => {
      saving.current = false;
      setWritePending(false);
    };
  }

  function answer(discard: boolean) {
    const action = pending.current;
    pending.current = null;
    dialog.current?.close();
    setAsking(false);
    if (discard) action?.discard();
    else action?.keep?.();
  }

  useEffect(() => {
    if (asking && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
      safeChoice.current?.focus();
    }
  }, [asking]);

  const finish = useCallback((proceed?: () => void) => {
    if (inDetail.current) {
      inDetail.current = false;
      onLeave();
    }
    proceed?.();
  }, [onLeave]);

  const leave = useCallback((proceed?: () => void) => {
    if (closing.current) return;
    if (inDetail.current && (window.history.state as StaffHistoryState)?.prabuStaffDetail === entryId) {
      closing.current = () => finish(proceed);
      window.history.back();
    } else {
      finish(proceed);
    }
  }, [entryId, finish]);

  const reset = useCallback(() => {
    closing.current = null;
    restoring.current = false;
    if ((window.history.state as StaffHistoryState)?.prabuStaffDetail === entryId) {
      window.history.replaceState({ ...window.history.state, prabuStaffDetail: null }, "");
    }
    finish();
  }, [entryId, finish]);

  function enter() {
    if (inDetail.current) return;
    if ((window.history.state as StaffHistoryState)?.prabuStaffDetail !== entryId) {
      window.history.pushState({ ...window.history.state, prabuStaffDetail: entryId }, "");
    }
    inDetail.current = true;
  }

  useEffect(() => {
    if (!navigationGuardRef) return;
    navigationGuardRef.current = (proceed, refresh) => {
      if (refresh) {
        if (refresh.userId !== userId || !dirtyForms().length) return proceed();
        // Keep edits intact during polling. Only an explicit refresh may ask to discard them.
        if (refresh.quiet) return;
      }
      guard(() => leave(proceed));
    };
    return () => { navigationGuardRef.current = null; };
  }, [guard, leave, navigationGuardRef, dirtyForms, userId]);

  useEffect(() => {
    function onPop(event: PopStateEvent) {
      if (!inDetail.current) return;
      const state = event.state as StaffHistoryState;
      if (state?.prabuInAppGuide) return;
      if (state?.prabuStaffDetail === entryId) {
        if (restoring.current) {
          restoring.current = false;
          guard(() => leave());
        }
        return;
      }
      if (closing.current) {
        const action = closing.current;
        closing.current = null;
        action();
      } else if (saving.current || dirtyForms().length) {
        restoring.current = true;
        window.history.forward();
      } else {
        finish();
      }
    }

    function onUnload(event: BeforeUnloadEvent) {
      if (!saving.current && !dirtyForms().length) return;
      event.preventDefault();
      event.returnValue = true;
    }

    window.addEventListener("popstate", onPop);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirtyForms, entryId, finish, guard, leave]);

  const dialogTitle = useId();
  const dialogDescription = useId();
  const confirmation = (
    <dialog ref={dialog} className="staff-discard-dialog" aria-labelledby={dialogTitle} aria-describedby={dialogDescription}
      onCancel={(event) => { event.preventDefault(); answer(false); }}>
      <h2 id={dialogTitle}>Perubahan belum tersimpan</h2>
      <p id={dialogDescription}>Buang perubahan sebelum meninggalkan halaman ini?</p>
      <div className="staff-dialog-actions">
        <button ref={safeChoice} className="button button-primary" type="button" onClick={() => answer(false)}>Lanjutkan mengedit</button>
        <button className="button button-secondary" type="button" onClick={() => answer(true)}>Buang perubahan</button>
      </div>
    </dialog>
  );

  return { formScope: { snapshots, confirmRecordChange, startSave, writePending }, enter, leave, reset, guard, confirmation };
}
