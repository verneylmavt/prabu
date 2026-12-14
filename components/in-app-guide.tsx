"use client";

import { BookOpenText, List, X } from "lucide-react";
import { createContext, useContext, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { ThemeControl } from "./theme-control";
import styles from "./in-app-guide.module.css";

const historyKey = "prabuInAppGuide";
const panelId = "panduan-panel";
const panelTitleId = "panduan-panel-judul";
const OpenGuide = createContext<((trigger: HTMLAnchorElement) => void) | null>(null);

export function InAppGuide({ compact = false }: { compact?: boolean }) {
  const openGuide = useContext(OpenGuide);

  function activate(event: MouseEvent<HTMLAnchorElement>) {
    if (!openGuide || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    openGuide(event.currentTarget);
  }

  return (
    <a
      href="/panduan"
      className="header-guide"
      title="Panduan Pengguna"
      aria-label="Panduan Pengguna"
      aria-haspopup={openGuide ? "dialog" : undefined}
      aria-controls={openGuide ? panelId : undefined}
      onClick={activate}
    >
      <BookOpenText size={18} aria-hidden="true" />
      <span>{compact ? "Panduan" : "Panduan Pengguna"}</span>
    </a>
  );
}

export function InAppGuideProvider({ children, content }: { children: ReactNode; content: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const task = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closing = useRef(false);

  useLayoutEffect(() => {
    function syncWithHistory() {
      closing.current = false;
      setIsOpen(Boolean(window.history.state?.[historyKey]));
    }

    window.addEventListener("popstate", syncWithHistory);
    return () => window.removeEventListener("popstate", syncWithHistory);
  }, []);

  useLayoutEffect(() => {
    const element = dialog.current;
    const background = task.current;
    if (!element || !isOpen) return;

    document.documentElement.classList.add(styles.modalOpen);
    element.showModal();
    closeButton.current?.focus({ preventScroll: true });
    background?.setAttribute("aria-hidden", "true");

    return () => {
      background?.removeAttribute("aria-hidden");
      element.close();
      document.documentElement.classList.remove(styles.modalOpen);
      opener.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  function openGuide(trigger: HTMLAnchorElement) {
    opener.current = trigger;
    if (!window.history.state?.[historyKey]) {
      window.history.pushState({ ...window.history.state, [historyKey]: true }, "");
    }
    setIsOpen(true);
  }

  function closeGuide() {
    if (closing.current) return;
    if (window.history.state?.[historyKey]) {
      closing.current = true;
      window.history.back();
    } else {
      setIsOpen(false);
    }
  }

  function followChapter(event: MouseEvent<HTMLDialogElement>) {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href^='#']") : null;
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(link.hash.slice(1));
    if (!target || !event.currentTarget.contains(target)) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
  }

  return (
    <OpenGuide.Provider value={openGuide}>
      <div className={styles.task} ref={task}>{children}</div>
      <dialog
        id={panelId}
        ref={dialog}
        className={styles.panel}
        aria-labelledby={panelTitleId}
        aria-modal="true"
        onClick={followChapter}
        onCancel={(event) => { event.preventDefault(); closeGuide(); }}
      >
        <header className={styles.bar}>
          <div className={styles.title}>
            <BookOpenText size={23} aria-hidden="true" />
            <h2 id={panelTitleId}>Panduan Pengguna PRABU TB</h2>
          </div>
          <div className={styles.actions}>
            <a href="#panduan-panel-isi" className={styles.control} aria-label="Daftar isi" title="Daftar isi">
              <List size={19} aria-hidden="true" />
            </a>
            <ThemeControl />
            <button ref={closeButton} type="button" className={styles.control} onClick={closeGuide} aria-label="Tutup panduan" title="Tutup panduan">
              <X size={21} aria-hidden="true" />
            </button>
          </div>
        </header>
        {isOpen && <div className={styles.reader}>{content}</div>}
      </dialog>
    </OpenGuide.Provider>
  );
}
